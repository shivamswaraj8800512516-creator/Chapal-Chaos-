/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { soundManager } from '../audio/SoundManager';
import {
  CityWorldActivity,
  isClearOfCityRoads,
  populateCityWorldDetails,
  updateCityWorldActivity,
} from './cityDetails';
import { getActiveSave, updateLiveBestScore } from './saveSystem';
import {
  getBlueZonePhaseSpecs,
  getInitialBlueZoneRadius,
  pickNextSafeZoneCenter,
} from './blueZone';
import { DailyModifierSpec, getDailyModifier } from './dailyModifier';
import {
  populateVillageWorldDetails,
  updateVillageWorldActivity,
  VillageWorldActivity,
} from './villageDetails';
import {
  commitUmbrellaMatrices,
  createRainyAtmosphere,
  RAINY_MUD_DIALOGUES,
  RAINY_WIND_DIALOGUES,
  RainyAtmosphereHandle,
  setNpcUmbrellaMatrix,
  updateRainyAtmosphere,
} from './rainyAtmosphere';
import {
  FALL_REACTION_DIALOGUES,
  getVehicleColliderSpec,
  LAYER_FOLIAGE_POLE,
  LAYER_HAZARD_AIR,
  LAYER_SOLID_WORLD,
  LAYER_WATER_EDGE,
  MASK_NPC_SOLID,
  MASK_PLAYER_SOLID,
  MASK_PROJECTILE_SOLID,
  MASK_VEHICLE_SOLID,
  pickSafeRandomPlayerSpawn,
  SlapstickReactionKind,
  SpatialCollider,
  SpatialCollisionWorld,
  testVehicleVsActor,
} from './physicsSystem';
import {
  GRAPHICS_PRESETS,
  GraphicsQuality,
  isMobileBrowser,
  loadSavedGraphicsQuality,
  saveGraphicsQuality,
} from './graphicsQuality';
import {
  applyGroundMacroNoise,
  createAnimatedWaterJetMaterial,
  createAnimatedWaterMaterial,
  createInstancedFoliage,
  createNoiseTerrainHills,
  createPlanarWaterReflector,
  createPostProcessingPipeline,
  createVolumetricSunShafts,
  createWaterSplashHitsUniform,
  getSoftParticleTexture,
  InstancedFoliageHandle,
  PlanarReflectorHandle,
  PostProcessHandle,
  VolumetricRaysHandle,
  WaterShaderHandle,
} from './visualRealism';
import {
  createAutoRickshaw,
  createBouncyCastle,
  createBreakDanceRide,
  createBumperCarsArena,
  createCartoonBanyanTree,
  createCartoonBullockCart,
  createCartoonGoat,
  createCartoonTemple,
  createCartoonWell,
  createChaiTapri,
  createChappalMesh,
  createCityBus,
  createCityCar,
  createCityMotorbike,
  createCityTruck,
  createCropField,
  createDesiCow,
  createDesiCycle,
  createDesiHandpump,
  createDiscoRide,
  createDragonCoaster,
  createDropTower,
  createFerrisWheel,
  createFishermanNpc,
  updateFishermanNpc,
  createFloatingBalloon,
  createFlyingBird,
  createFruitTree,
  createGaonBagichaGarden,
  createGoldenSamosa,
  createHauntedHouse,
  createHorseTanga,
  createKiddieHelicopterRide,
  createLPGCylinder,
  createMautKaKuan,
  createMelaActivityBooth,
  createMelaArch,
  createMerryGoRound,
  createMithaiStall,
  createMohallaHouse,
  createMovingBailGadi,
  createOctopusRide,
  createPerimeterFence,
  createPirateSwing,
  createPlayerGlider,
  createPowerUpMesh,
  createRangerPendulum,
  createRoadPothole,
  createSkyCloud,
  createBullockHalPlow,
  createEmptyPlowedField,
  createFlowingWaterTexture,
  createGaonBazaar,
  createHarvestWorker,
  createStreetDog,
  createStreetLamp,
  createToraToraRide,
  createToyTrainRide,
  createTractorWithHal,
  createTransformerPole,
  createVillageHut,
  createVillageLake,
  updateVillageLake,
  createVillageTractor,
  createVipHalo,
  createWaveSwinger,
  FruitTreeKind,
  getAsphaltPBR,
  getDirtPBR,
  getGrassPBR,
  getKhanjaRoadPBR,
  getKhanjaSpurPBR,
  getMelaPlazaPBR,
  getMudPBR,
  getPaverPBR,
  getRainyWetGrassPBR,
  setTextureAnisotropy,
  updateTreeWind,
} from './proceduralModels';
import { updateCropWind } from './realisticCrops';
import {
  CameraMode,
  ChappalProjectile,
  FloatingText,
  GameMode,
  GameStats,
  getLevelConfig,
  GoldenSamosaEntity,
  isVehicleType,
  Landmark,
  LevelConfig,
  LPGCylinderEntity,
  MEME_DIALOGUES,
  NPCEntity,
  PowerUpEntity,
  PowerUpType,
  sanitizeDialogueText,
  VehicleNPCType,
  WeaponType,
  WorldParticle,
} from './types';
import {
  distanceToNearestVillageRoad,
  findNearestPointOnVillageRoad,
  getCropFieldInlets,
  getHarvestToBazaarRoute,
  getVillageRoadPolylines,
  getVillageVehicleTrafficLoops,
  isNearIrrigationCanal,
  Point2D,
  sampleVillageWaterAt,
  VILLAGE_BAGICHA,
  VILLAGE_BAZAAR,
  VILLAGE_CROP_FIELDS,
  VILLAGE_HUTS,
  VILLAGE_LAKE,
  VILLAGE_MAP_BOUND,
  VILLAGE_PLOWED_FIELDS,
  VillageWaterSample,
} from './villageLayout';

type ObstacleCollider = SpatialCollider;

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
  public mapBound: number = MAP_BOUND;

  // Level & Mode State (5 Maps × 5 Levels Each!)
  public currentMap: GameMode = 'city';
  public currentLevel: number = 1;
  public levelConfig: LevelConfig = getLevelConfig('city', 1);
  public mode: GameMode = 'city';

  // Environment & Lighting
  public dirLight!: THREE.DirectionalLight;
  public hemiLight!: THREE.HemisphereLight;
  public rimLight: THREE.DirectionalLight | null = null;
  public groundMesh!: THREE.Mesh;
  private rainStreaks: THREE.LineSegments | null = null;
  private rainDropMeta: Float32Array | null = null;
  private flowingWaterTex: THREE.CanvasTexture | null = null;
  private fishermanGroups: THREE.Group[] = [];
  private plowingUnits: Array<{
    mesh: THREE.Group;
    cx: number;
    cz: number;
    halfLen: number;
    rows: number[];
    rowIdx: number;
    dir: 1 | -1;
    posAlong: number;
    speed: number;
    isBullock: boolean;
    dustAccum: number;
  }> = [];
  private harvestWorkers: Array<{
    mesh: THREE.Group;
    carryLoad: THREE.Object3D | null;
    leftLeg: THREE.Object3D | null;
    rightLeg: THREE.Object3D | null;
    route: Point2D[];
    idx: number;
    state: 'harvest' | 'toBazaar' | 'sell' | 'toField';
    timer: number;
    speed: number;
    phase: number;
  }> = [];
  private potholeSpots: Array<{ x: number; z: number; r: number }> = [];
  private vehicleTraffic: Map<
    string,
    {
      points: Array<{ x: number; z: number }>;
      segIdx: number;
      t: number;
      dir: 1 | -1;
      laneOffset: number;
    }
  > = new Map();
  private ambientMotes: THREE.Points | null = null;
  private skyDomeMesh: THREE.Mesh | null = null;
  private skyUniforms: Record<string, THREE.IUniform> | null = null;
  private baseDirIntensity: number = 1.65;
  private baseHemiIntensity: number = 0.85;
  private sunOffsetVec = new THREE.Vector3(58, 76, 48);
  public lightningTimer: number = 0;
  private streetLampBulbs: THREE.MeshStandardMaterial[] = [];
  private transformerPositions: THREE.Vector3[] = [];
  private blackoutSparkTimer: number = 0;

  // Authentic 3D Indian Mela Animated Attractions (All 16 Rides + Maut Ka Kuan)
  private melaFerris: { wheelGroup: THREE.Group; gondolas: THREE.Group[] } | null = null;
  private melaCarousel: { rotorGroup: THREE.Group; horses: THREE.Group[] } | null = null;
  private melaPirate: { swingPivot: THREE.Group } | null = null;
  private melaMaut: { vehicles: Array<{ pivot: THREE.Group; speed: number }> } | null = null;
  private melaBreakDance: { turntable: THREE.Group; clusters: THREE.Group[]; cars: THREE.Group[] } | null = null;
  private melaDragon: { curve: THREE.CatmullRomCurve3; cars: THREE.Group[] } | null = null;
  private melaRanger: { armPivot: THREE.Group; gondolaDisc: THREE.Group } | null = null;
  private melaDropTower: { carriage: THREE.Group } | null = null;
  private melaWaveSwinger: { canopyGroup: THREE.Group; chairs: THREE.Group[] } | null = null;
  private melaOctopus: { rotor: THREE.Group; arms: THREE.Group[]; pods: THREE.Group[] } | null = null;
  private melaToraTora: { rotor: THREE.Group; armGroup: THREE.Group } | null = null;
  private melaBumperCars: { cars: Array<{ mesh: THREE.Group; x: number; z: number; vx: number; vz: number }> } | null = null;
  private melaDisco: { carriage: THREE.Group; disc: THREE.Group } | null = null;
  private melaHaunted: { ghosts: THREE.Group[]; eyes: THREE.MeshBasicMaterial } | null = null;
  private melaToyTrain: { trainPivot: THREE.Group; bogies: THREE.Group[] } | null = null;
  private melaHeli: { rotor: THREE.Group; arms: THREE.Group[]; blades: THREE.Mesh[] } | null = null;
  private melaBouncy: { jumpers: THREE.Mesh[] } | null = null;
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
  private cityActivity: CityWorldActivity | null = null;
  private villageActivity: VillageWorldActivity | null = null;
  private rainyAtm: RainyAtmosphereHandle | null = null;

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

  // Universal Spatial Collision World (Box/Cylinder/Capsule + Layers + CCD!)
  private collisionWorld = new SpatialCollisionWorld();
  private obstacles: ObstacleCollider[] = [];
  private obstacleHitCooldown: number = 0;
  private vehicleBumpCooldown: number = 0;
  private spawnGraceTimer: number = 2.0;
  private dizzyStarsGroup: THREE.Group | null = null;
  private fallPhase: 'none' | 'falling' | 'splat' | 'dizzy' | 'recovering' = 'none';
  private fallImpactTimer: number = 0;
  private recoverBounceTimer: number = 0;
  private fallLaughTimer: number = 0;
  private _sweepOut = { x: 0, z: 0 };
  private _vehHitOut = { hit: false, nx: 0, nz: 0, depth: 0 };

  // Wasted Chappal Tracker (>10 wasted -> -5 HP per extra miss)
  private throwIdCounter: number = 1;
  private throwTrackers: Map<number, ThrowTracker> = new Map();

  // Player state & steering physics
  public playerGroup!: THREE.Group;
  public playerPos = new THREE.Vector3(0, 8.5, 10);
  public playerVel = new THREE.Vector3(0, 0, 0);
  public playerRot = new THREE.Euler(0, 0, 0, 'YXZ');
  public targetHeading = 0;
  public playerSpeed = 14.0;
  public playerHealth = 100;
  public maxHealth = 100;
  public isBeaten = false;
  public beatTimer = 0;
  public escapeMeter = 0;
  public attackersCount = 0;
  public activeWeapon: WeaponType = 'hawai';
  public bombCooldown = 0;
  public bombVisibleTimer = 0;
  private bombScheduleElapsed: number[] = [];
  private bombScheduleIdx = 0;
  public rocketUses = 0;
  public rocketDisabledTimer = 0;
  public tripleUses = 0;
  public tripleDisabledTimer = 0;
  private throwCooldown = 0;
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

  private particleInst: THREE.InstancedMesh | null = null;
  private particlePoolCap: number = 145;
  private particleGroup!: THREE.Group;
  private waterRipplePool: Array<{
    mesh: THREE.Mesh;
    active: boolean;
    life: number;
    maxLife: number;
    maxScale: number;
    vx: number;
    vz: number;
  }> = [];
  private waterRippleTex: THREE.CanvasTexture | null = null;
  private sharedWaterTime: THREE.IUniform<number> = { value: 0 };
  private sharedSplashHits: THREE.IUniform<THREE.Vector4[]> = createWaterSplashHitsUniform();
  private splashHitSlot = 0;
  private waterZonesWorld: Array<{ x: number; z: number; r: number }> = [];
  private isMobileDevice: boolean = isMobileBrowser();
  private vehicleNpcs: NPCEntity[] = [];
  private frameCounter = 0;
  private reflectionSkipCounter = 0;
  private npcSpatialCells: Map<number, number[]> = new Map();
  private npcSpatialBuckets: number[][] = [];
  private waterWakeTimer = 0;
  private lastDirSnapX = 99999;
  private lastDirSnapZ = 99999;
  private targetReticle!: THREE.Mesh;
  private reticleTimer = 0;

  // Input & heading-aligned joystick states
  public keys: Record<string, boolean> = {};
  public touchMove = { x: 0, y: 0 };
  private smoothTouchMove = { x: 0, y: 0 };
  public isJoystickActive = false;
  private dragRefYaw = 0;
  private keyRefYaw = 0;
  private wasKeyMoveActive = false;
  public joystickStraightenedAt = 0;
  public currentHeadingDeg = 0;
  private pendingRandomSpawn = true;
  private lastSpawnPos: { x: number; z: number } | null = null;
  public isBoosting = false;

  // Stats
  public maxComboThisRun: number = 0;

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
    levelGoal: 220,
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
  public onQualityChange?: (quality: GraphicsQuality) => void;

  public graphicsQuality: GraphicsQuality = 'medium';
  private postProcess: PostProcessHandle | null = null;
  private waterReflector: PlanarReflectorHandle | null = null;
  private reflectionHiddenObjs: THREE.Object3D[] = [];
  private waterHandles: WaterShaderHandle[] = [];
  private volumetricRays: VolumetricRaysHandle | null = null;
  private instancedFoliage: InstancedFoliageHandle | null = null;
  private noiseTerrainGroup: THREE.Group | null = null;
  private villageLakeMesh: THREE.Group | null = null;
  private lakeAnimTime = 0;
  private treePhysics: Array<{
    mesh: THREE.Group;
    baseRotX: number;
    baseRotZ: number;
    rotX: number;
    rotZ: number;
    velX: number;
    velZ: number;
    x: number;
    z: number;
    radius: number;
    height: number;
    stiffness: number;
    damping: number;
  }> = [];
  private treeWakeCooldown = 0;
  private shockwavePool: Array<{
    mesh: THREE.Mesh;
    active: boolean;
    life: number;
    maxLife: number;
    maxScale: number;
  }> = [];
  private trailSpawnAccum: number = 0;

  public isBlackout: boolean = false;
  private blackoutTimer: number = 11.0;
  private blackoutDuration: number = 0;
  private surpriseCrashTimer: number = 28.0;
  private isSurpriseTumbling: boolean = false;
  private isPlaying: boolean = false;
  private isLoading: boolean = false;
  private isLevelCleared: boolean = false;

  private isSoftwareGl: boolean;
  private animFrameId: number = 0;
  private isDestroyed: boolean = false;
  private projectileIdCounter = 1;
  private floatingIdCounter = 1;
  private currentZone = '';
  private idleHoverTime = 0;
  private timerSyncAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialMap: GameMode = 'city',
    initialLevel: number = 1,
    options?: { deferInitialBuild?: boolean }
  ) {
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
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.graphicsQuality = loadSavedGraphicsQuality(this.isSoftwareGl);
    const qPreset = GRAPHICS_PRESETS[this.graphicsQuality];

    const { w: initW, h: initH } = this.getViewportSize();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.isSoftwareGl && this.graphicsQuality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    const initPixelCap = this.isMobileDevice
      ? Math.min(qPreset.pixelRatioCap, this.graphicsQuality === 'high' ? 1.65 : 1.25)
      : qPreset.pixelRatioCap;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, initPixelCap)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && qPreset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(initW, initH);
    try {
      setTextureAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    } catch {}

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, initW / initH, 0.1, 900);

    const deferInitialBuild = Boolean(options?.deferInitialBuild);

    if (!deferInitialBuild) {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environmentIntensity = 0.4;
        pmrem.dispose();
      } catch {}
    }

    try {
      this.stats.bestScore = getActiveSave().bestScore;
    } catch {}

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAnimationFrame(this.animFrameId);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.rebuildWorld(this.isPlaying);
      this.startLoop();
    });

    this.setupInputs();
    this.setupResize();
    this.tick = this.tick.bind(this);

    if (deferInitialBuild) {
      this.isLoading = true;
    } else {
      this.rebuildWorld(false);
      this.ensurePostProcessing();
      this.startLoop();
    }
  }

  public getCurrentMap(): GameMode {
    return this.currentMap;
  }

  public getCurrentLevel(): number {
    return this.currentLevel;
  }

  private nextUiFrame(): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      const t = window.setTimeout(finish, 32);
      requestAnimationFrame(() => {
        window.clearTimeout(t);
        finish();
      });
    });
  }

  private hasVisibleWaterNearCamera(): boolean {
    if (this.mode === 'rainy') return true;
    const cx = this.camera.position.x;
    const cz = this.camera.position.z;
    for (let i = 0; i < this.waterZonesWorld.length; i++) {
      const z = this.waterZonesWorld[i];
      const maxD = 122 + z.r;
      const dx = z.x - cx;
      const dz = z.z - cz;
      if (dx * dx + dz * dz <= maxD * maxD) return true;
    }
    return false;
  }

  private renderCurrentFrame(): void {
    const qPreset = GRAPHICS_PRESETS[this.graphicsQuality];
    const useComposer = Boolean(
      this.postProcess &&
      !this.isSoftwareGl &&
      !this.postProcessFailed &&
      (qPreset.bloomEnabled || qPreset.colorGradingEnabled)
    );
    const encodeVal = useComposer ? 0.0 : 1.0;
    const nearWater = !this.isSoftwareGl && Boolean(this.waterReflector) && this.hasVisibleWaterNearCamera();
    const reflVal = nearWater ? 1.0 : 0.0;
    for (let i = 0; i < this.waterHandles.length; i++) {
      const u = this.waterHandles[i].uniforms;
      if (u.uEncodeOutput) u.uEncodeOutput.value = encodeVal;
      if (u.uHasReflect && u.uHasReflect.value !== reflVal) u.uHasReflect.value = reflVal;
    }
    if (this.waterReflector && nearWater) {
      this.reflectionSkipCounter++;
      const cadence =
        this.graphicsQuality === 'low' ? 3 :
        this.graphicsQuality === 'medium' || this.isMobileDevice ? 2 :
        1;
      if (this.reflectionSkipCounter === 1 || this.reflectionSkipCounter % cadence === 0) {
        const waterPlaneY = this.mode === 'rainy' ? 0.1 : 0.24;
        const clipOff = this.mode === 'rainy' ? -0.055 : -0.08;
        this.waterReflector.update(
          this.renderer,
          this.scene,
          this.camera,
          waterPlaneY,
          this.reflectionHiddenObjs,
          clipOff
        );
      }
    }
    if (useComposer && this.postProcess) {
      try {
        this.postProcess.composer.render();
      } catch {
        this.postProcessFailed = true;
        try { this.postProcess.dispose(); } catch {}
        this.postProcess = null;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public async runInitialWarmup(
    mapId: GameMode,
    levelNumber: number = 1,
    onProgress?: (progress: number, label: string) => void
  ): Promise<void> {
    if (this.isDestroyed) return;
    this.isLoading = true;
    this.currentMap = mapId;
    this.currentLevel = Math.max(1, Math.min(5, levelNumber));
    this.levelConfig = getLevelConfig(mapId, this.currentLevel);
    this.mode = this.levelConfig.mode;

    onProgress?.(10, '3D Engine start ho raha hai...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.4;
      pmrem.dispose();
    } catch {}

    onProgress?.(32, 'Shehar, gaon aur ped ban rahe hain...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    this.rebuildWorld(false, true);

    onProgress?.(60, 'Janwar, bheed aur lights taiyar ho rahe hain...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    this.ensurePostProcessing();

    onProgress?.(78, 'Graphics shaders compile ho rahe hain...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    if (!this.isSoftwareGl) {
      try { this.renderer.compile(this.scene, this.camera); } catch {}
    }

    onProgress?.(92, 'Smooth frames warm-up ho rahe hain...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    // Pre-render 2 frames behind the LoadingScreen so GPU uploads & shadows finish before fade-out
    this.updateCamera(0.016);
    this.renderCurrentFrame();
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    this.renderCurrentFrame();
    this.clock.getDelta(); // Flush accumulated warmup dt so frame 1 starts cleanly

    onProgress?.(100, 'Taiyar hai!');
    this.isLoading = false;
    this.startLoop();
  }

  public async loadMapLevelAsync(
    mapId: GameMode,
    levelNumber: number = 1,
    startPlaying: boolean = true,
    preserveMatch: boolean = false,
    dailyModeOverride?: boolean,
    onProgress?: (progress: number, label: string) => void
  ): Promise<void> {
    if (this.isDestroyed) return;
    this.isLoading = true;
    onProgress?.(12, 'Naya map taiyar ho raha hai...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    onProgress?.(44, 'Roads, ped aur janwar load ho rahe hain...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    this.loadMapLevel(mapId, levelNumber, startPlaying, preserveMatch, dailyModeOverride);

    onProgress?.(76, 'Shaders aur lighting set ho rahi hai...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    if (!this.isSoftwareGl) {
      try { this.renderer.compile(this.scene, this.camera); } catch {}
    }

    onProgress?.(92, 'Smooth start warm-up...');
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    this.updateCamera(0.016);
    this.renderCurrentFrame();
    await this.nextUiFrame();
    if (this.isDestroyed) return;

    this.renderCurrentFrame();
    this.clock.getDelta();

    onProgress?.(100, 'Taiyar hai!');
    this.isLoading = false;
  }

  public beginMatchAudio(playOpeningDialogue: boolean = true): void {
    if (this.isDestroyed || !this.isPlaying) return;
    soundManager.startModeAmbience(this.mode);
    soundManager.playDhol(true);
    if (playOpeningDialogue) {
      soundManager.playMemeDialogueById(69, { force: true });
    }
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  public syncAccountBestScore(bestScore: number): void {
    this.stats.bestScore = Math.max(0, Math.floor(bestScore));
    this.onStatsChange?.({ ...this.stats });
  }

  private getViewportSize(): { w: number; h: number } {
    const parent = this.canvas?.parentElement;
    const rawW = (parent && parent.clientWidth) || window.innerWidth || 0;
    const rawH = (parent && parent.clientHeight) || window.innerHeight || 0;
    return {
      w: Math.max(1, rawW > 0 ? rawW : 1280),
      h: Math.max(1, rawH > 0 ? rawH : 720),
    };
  }

  private resizeObserver: ResizeObserver | null = null;
  private postProcessFailed: boolean = false;

  private ensurePostProcessing() {
    const qPreset = GRAPHICS_PRESETS[this.graphicsQuality];
    if (
      this.isSoftwareGl ||
      this.postProcessFailed ||
      (!qPreset.bloomEnabled && !qPreset.colorGradingEnabled)
    ) {
      if (this.postProcess) {
        this.postProcess.dispose();
        this.postProcess = null;
      }
      return;
    }
    const { w, h } = this.getViewportSize();
    if (!this.postProcess) {
      try {
        this.postProcess = createPostProcessingPipeline(
          this.renderer,
          this.scene,
          this.camera,
          this.mode,
          this.graphicsQuality
        );
        this.postProcess.resize(w, h, this.graphicsQuality);
      } catch {
        this.postProcessFailed = true;
        this.postProcess = null;
      }
    } else {
      this.postProcess.resize(w, h, this.graphicsQuality);
      this.postProcess.updateForMode(this.mode, this.graphicsQuality);
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality) {
    const effective = this.isSoftwareGl ? 'low' : quality;
    if (this.graphicsQuality === effective) return;
    this.graphicsQuality = effective;
    saveGraphicsQuality(effective);
    const p = GRAPHICS_PRESETS[effective];
    const effectivePixelCap = this.isMobileDevice
      ? Math.min(p.pixelRatioCap, effective === 'high' ? 1.65 : 1.25)
      : p.pixelRatioCap;
    const effectiveShadowSize = this.isMobileDevice
      ? Math.min(p.shadowMapSize, effective === 'high' ? 1536 : 1024)
      : p.shadowMapSize;

    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, effectivePixelCap)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && p.shadowsEnabled;
    if (this.dirLight) {
      const enableSh = !this.isSoftwareGl && p.shadowsEnabled;
      this.dirLight.castShadow = enableSh;
      if (enableSh) {
        this.dirLight.shadow.mapSize.set(effectiveShadowSize, effectiveShadowSize);
        const sd = p.shadowFrustum;
        this.dirLight.shadow.camera.left = -sd;
        this.dirLight.shadow.camera.right = sd;
        this.dirLight.shadow.camera.top = sd;
        this.dirLight.shadow.camera.bottom = -sd;
        this.dirLight.shadow.camera.updateProjectionMatrix();
        this.dirLight.shadow.radius = effective === 'high' ? 2.15 : p.shadowRadius;
        this.dirLight.shadow.map?.dispose();
        this.dirLight.shadow.map = null;
      }
    }
    this.applyQualityLightingBoost();
    this.renderer.shadowMap.needsUpdate = true;

    const castMobShadow = !this.isSoftwareGl && p.shadowsEnabled && quality !== 'low';
    [this.instBody, this.instHead, this.instArmL, this.instArmR, this.instLegL, this.instLegR, this.instWeapon].forEach((m) => {
      if (m) {
        m.castShadow = castMobShadow;
        m.receiveShadow = castMobShadow;
      }
    });

    if (this.volumetricRays) {
      this.volumetricRays.group.visible = p.volumetricRays;
    }

    if (this.instancedFoliage) {
      this.scene.remove(this.instancedFoliage.group);
      this.instancedFoliage = null;
    }
    if (this.noiseTerrainGroup) {
      this.scene.remove(this.noiseTerrainGroup);
      this.noiseTerrainGroup = null;
    }
    this.noiseTerrainGroup = createNoiseTerrainHills(this.mapBound, this.mode, quality);
    this.scene.add(this.noiseTerrainGroup);
    if (this.groundMesh && this.groundMesh.material instanceof THREE.MeshStandardMaterial) {
      applyGroundMacroNoise(this.groundMesh.material, this.mode, quality);
    }
    this.buildRealismFoliage();
    this.ensurePostProcessing();
    this.setupWaterReflector();
    this.onQualityChange?.(quality);
    this.onToast?.(`✨ Graphics: ${p.label}`, false);
  }

  private buildRealismFoliage() {
    const isVillage = this.mode === 'village' || this.mode === 'rainy';
    const isExcluded = (x: number, z: number): boolean => {
      if (Math.hypot(x, z) < 16) return true;
      if (isVillage) {
        if (distanceToNearestVillageRoad(x, z) < 0.95) return true;
        if (this.mode === 'village' && isNearIrrigationCanal(x, z, 2.0)) return true;
        if (Math.abs(x - VILLAGE_BAZAAR.x) < VILLAGE_BAZAAR.w * 0.56 && Math.abs(z - VILLAGE_BAZAAR.z) < VILLAGE_BAZAAR.d * 0.6) return true;
        if (Math.hypot((x - VILLAGE_LAKE.x) / (VILLAGE_LAKE.rx + 3.8), (z - VILLAGE_LAKE.z) / (VILLAGE_LAKE.rz + 3.8)) < 1.0) return true;
        for (const cf of VILLAGE_CROP_FIELDS) {
          if (Math.abs(x - cf.x) < cf.w * 0.53 && Math.abs(z - cf.z) < cf.d * 0.53) return true;
        }
        for (const pf of VILLAGE_PLOWED_FIELDS) {
          if (Math.abs(x - pf.x) < pf.w * 0.53 && Math.abs(z - pf.z) < pf.d * 0.53) return true;
        }
        for (const hut of VILLAGE_HUTS) {
          if (Math.hypot(x - hut.x, z - hut.z) < 5.6) return true;
        }
        return false;
      }
      // Keep main city/mela roads, grid corridors, sidewalks & intersections completely clear of shrubs/flowers
      if (Math.abs(x) < 13 || Math.abs(z) < 13) return true;
      if (Math.abs(Math.abs(x) - 64) < 10 || Math.abs(Math.abs(z) - 64) < 10) return true;
      if (Math.abs(x % 64) < 9 || Math.abs(z % 64) < 9) return true;
      if (x > -58 && x < -10 && z > 13 && z < 57) return true;
      return false;
    };
    this.instancedFoliage = createInstancedFoliage(this.mapBound, this.mode, this.graphicsQuality, isExcluded);
    this.scene.add(this.instancedFoliage.group);
  }

  private upgradeTaggedWaterSurfaces() {
    const fogCol = this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.color : new THREE.Color(0xc9dff2);
    const fogDens = this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.density : 0.0024;
    const isRainy = this.mode === 'rainy';
    this.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData?.isWaterJet) {
        const handle = createAnimatedWaterJetMaterial(this.mode);
        obj.material = handle.material;
        this.waterHandles.push(handle);
        this.reflectionHiddenObjs.push(obj);
        return;
      }
      if (obj.userData?.isWaterSurface) {
        const style = obj.userData.waterStyle as string | undefined;
        const isPuddle = style === 'puddle';
        const waveAmp =
          isPuddle ? 0.0 :
          style === 'paddy' ? 0.005 :
          style === 'canal' ? 0.008 :
          style === 'well' || style === 'tubewell' || style === 'fountain' ? 0.01 :
          0.018;
        const handle = createAnimatedWaterMaterial(this.mode, this.sunOffsetVec, fogCol, fogDens, {
          opacity:
            isPuddle ? 0.92 :
            style === 'paddy' ? 0.78 :
            style === 'well' ? 0.94 :
            style === 'tubewell' ? 0.92 :
            0.92,
          scale:
            isPuddle ? 0.28 :
            style === 'well' ? 1.05 :
            style === 'tubewell' ? 1.25 :
            style === 'canal' ? 0.48 :
            style === 'paddy' ? 0.42 :
            0.28,
          flowSpeed:
            isPuddle ? 0.06 :
            style === 'canal' ? 1.25 :
            style === 'tubewell' ? 0.65 :
            style === 'fountain' ? 0.45 :
            style === 'lake' ? 0.22 :
            0.15,
          splashStrength: style === 'tubewell' || style === 'fountain' ? 1.0 : style === 'well' ? 0.55 : 0.0,
          foamStrength:
            isPuddle ? 0.0 :
            style === 'tubewell' ? 0.58 :
            style === 'canal' ? 0.36 :
            style === 'lake' ? 0.44 :
            style === 'well' ? 0.34 :
            0.16,
          isPuddle,
          waveAmp,
          reflectStrength: isPuddle ? 0.96 : style === 'lake' ? 0.96 : style === 'paddy' ? 0.92 : 0.94,
          deepColor:
            isPuddle ? 0x0b2530 :
            style === 'paddy' ? 0x204d57 :
            style === 'tubewell' ? 0x0b6c8c :
            style === 'well' ? 0x074359 :
            style === 'canal' ? 0x0b5873 :
            undefined,
          shallowColor:
            isPuddle ? 0x1d4d5e :
            style === 'paddy' ? 0x3e828c :
            style === 'tubewell' ? 0x2ac2e0 :
            style === 'well' ? 0x168db0 :
            style === 'canal' ? 0x219ebc :
            isRainy ? 0x266275 : undefined,
          sharedTime: this.sharedWaterTime,
          sharedSplashHits: this.sharedSplashHits,
        });
        obj.material = handle.material;
        this.waterHandles.push(handle);
        this.reflectionHiddenObjs.push(obj);

        obj.updateWorldMatrix(true, false);
        if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
        if (obj.geometry.boundingSphere) {
          _vecA.copy(obj.geometry.boundingSphere.center).applyMatrix4(obj.matrixWorld);
          this.waterZonesWorld.push({
            x: _vecA.x,
            z: _vecA.z,
            r: Math.min(80, obj.geometry.boundingSphere.radius),
          });
        }
      }
    });
    if (this.rainStreaks) this.reflectionHiddenObjs.push(this.rainStreaks);
    if (this.rainyAtm) this.reflectionHiddenObjs.push(this.rainyAtm.rippleInst, this.rainyAtm.splashInst);
    if (this.volumetricRays) this.reflectionHiddenObjs.push(this.volumetricRays.group);
    if (this.instancedFoliage) this.reflectionHiddenObjs.push(this.instancedFoliage.group);
    if (this.ambientMotes) this.reflectionHiddenObjs.push(this.ambientMotes);
  }

  private setupWaterReflector() {
    if (this.waterReflector) {
      this.waterReflector.dispose();
      this.waterReflector = null;
    }
    const enablePlanar = !this.isSoftwareGl && this.waterHandles.length > 0;
    if (!enablePlanar) {
      for (let i = 0; i < this.waterHandles.length; i++) {
        const u = this.waterHandles[i].uniforms;
        if (u.uHasReflect) u.uHasReflect.value = 0.0;
        if (u.uReflectMap) u.uReflectMap.value = null;
      }
      return;
    }
    const parent = this.canvas?.parentElement;
    const w = (parent && parent.clientWidth) || window.innerWidth || 1280;
    const h = (parent && parent.clientHeight) || window.innerHeight || 720;
    this.waterReflector = createPlanarWaterReflector(this.renderer, w, h, this.graphicsQuality);
    for (let i = 0; i < this.waterHandles.length; i++) {
      const u = this.waterHandles[i].uniforms;
      if (u.uReflectMap) u.uReflectMap.value = this.waterReflector.renderTarget.texture;
      if (u.uReflectMatrix) u.uReflectMatrix.value = this.waterReflector.textureMatrix;
      if (u.uHasReflect) u.uHasReflect.value = 1.0;
    }
  }

  private registerObstacle(
    kind: ObstacleCollider['kind'],
    x: number,
    y: number,
    z: number,
    radiusXZ: number,
    minY: number,
    maxY: number,
    mesh?: THREE.Group,
    opts?: {
      shape?: 'cylinder' | 'box' | 'capsule';
      halfW?: number;
      halfD?: number;
      rotY?: number;
      layer?: number;
    }
  ): ObstacleCollider {
    const isAir = kind === 'cloud' || kind === 'bird';
    const isFoliageOrPole = kind === 'tree' || kind === 'pole';
    const isWater = kind === 'water';
    const layer =
      opts?.layer ??
      (isAir
        ? LAYER_HAZARD_AIR
        : isWater
          ? LAYER_WATER_EDGE
          : isFoliageOrPole
            ? LAYER_FOLIAGE_POLE
            : LAYER_SOLID_WORLD);
    const shape = opts?.shape ?? 'cylinder';
    const halfW = opts?.halfW ?? radiusXZ;
    const halfD = opts?.halfD ?? radiusXZ;
    const obs = this.collisionWorld.addCollider({
      id: `${kind}-${this.obstacles.length}`,
      kind,
      shape,
      layer,
      x,
      y,
      z,
      radiusXZ,
      halfW,
      halfD,
      rotY: opts?.rotY ?? 0,
      minY,
      maxY,
      isDynamic: isAir,
      mesh,
    });
    this.obstacles.push(obs);
    return obs;
  }

  private awardScore(basePoints: number): number {
    const mult = this.isDailyMode ? this.dailyModifier.scoreMultiplier : 1;
    const finalPts = Math.round(basePoints * mult);
    this.stats.score += finalPts;
    if (this.stats.combo > this.maxComboThisRun) {
      this.maxComboThisRun = this.stats.combo;
    }
    if (this.stats.score > this.stats.bestScore) {
      this.stats.bestScore = this.stats.score;
      try { updateLiveBestScore(this.stats.bestScore, this.maxComboThisRun); } catch {}
    }
    return finalPts;
  }

  private rebuildWorld(startAudio: boolean, skipCompile: boolean = false) {
    this.streetLampBulbs = [];
    this.transformerPositions = [];
    this.particleInst = null;
    this.waterRipplePool = [];
    this.waterZonesWorld = [];
    this.vehicleNpcs = [];
    this.reflectionSkipCounter = 0;
    this.lastDirSnapX = 99999;
    this.lastDirSnapZ = 99999;
    this.waterWakeTimer = 0;
    this.sharedWaterTime.value = 0;
    for (let s = 0; s < this.sharedSplashHits.value.length; s++) {
      this.sharedSplashHits.value[s].set(0, 0, -999, 0);
    }
    this.obstacles = [];
    this.collisionWorld.clear();
    this.dizzyStarsGroup = null;
    this.fallPhase = 'none';
    this.fallImpactTimer = 0;
    this.recoverBounceTimer = 0;
    this.melaFerris = null;
    this.melaCarousel = null;
    this.melaPirate = null;
    this.melaMaut = null;
    this.melaBreakDance = null;
    this.melaDragon = null;
    this.melaRanger = null;
    this.melaDropTower = null;
    this.melaWaveSwinger = null;
    this.melaOctopus = null;
    this.melaToraTora = null;
    this.melaBumperCars = null;
    this.melaDisco = null;
    this.melaHaunted = null;
    this.melaToyTrain = null;
    this.melaHeli = null;
    this.melaBouncy = null;
    this.melaBalloons = [];
    this.blueZoneWallMesh = null;
    this.blueZoneRingMesh = null;
    this.safeZoneRingMesh = null;
    this.skyDomeMesh = null;
    this.skyUniforms = null;
    this.rimLight = null;
    this.rainStreaks = null;
    this.rainDropMeta = null;
    if (this.waterReflector) {
      this.waterReflector.dispose();
      this.waterReflector = null;
    }
    this.reflectionHiddenObjs = [];
    if (this.flowingWaterTex) {
      this.flowingWaterTex.dispose();
      this.flowingWaterTex = null;
    }
    this.fishermanGroups = [];
    this.plowingUnits = [];
    this.harvestWorkers = [];
    this.potholeSpots = [];
    this.vehicleTraffic.clear();
    this.waterHandles.forEach((wh) => wh.material.dispose());
    this.waterHandles = [];
    this.volumetricRays = null;
    this.cityActivity = null;
    this.villageActivity = null;
    this.rainyAtm = null;
    this.instancedFoliage = null;
    this.noiseTerrainGroup = null;
    this.villageLakeMesh = null;
    this.lakeAnimTime = 0;
    this.treePhysics = [];
    this.treeWakeCooldown = 0;
    this.shockwavePool = [];
    this.ambientMotes = null;
    this.instBody = this.instHead = this.instArmL = this.instArmR = this.instLegL = this.instLegR = this.instWeapon = null;

    this.initLightsAndSky();
    this.buildEnvironment();
    this.noiseTerrainGroup = createNoiseTerrainHills(this.mapBound, this.mode, this.graphicsQuality);
    this.scene.add(this.noiseTerrainGroup);
    this.buildRealismFoliage();
    this.volumetricRays = createVolumetricSunShafts(this.mode, this.sunOffsetVec, this.mapBound);
    this.volumetricRays.group.visible = GRAPHICS_PRESETS[this.graphicsQuality].volumetricRays;
    this.scene.add(this.volumetricRays.group);
    this.initFxObjects();
    this.buildBlueZoneMeshes();
    this.initPlayer();
    this.spawnSkyCloudsAndBirds();
    this.spawnInstancedCrowdAndEntities();
    this.upgradeTaggedWaterSurfaces();
    this.setupWaterReflector();
    this.spawnLPGAndSamosas();
    this.spawnPowerUps();
    this.ensurePostProcessing();

    if (!skipCompile && !this.isSoftwareGl) {
      try { this.renderer.compile(this.scene, this.camera); } catch {}
    }

    if (startAudio && !this.isLoading) {
      soundManager.startModeAmbience(this.mode);
    }
  }

  private buildSkyDome(
    topHex: number,
    midHex: number,
    horizonHex: number,
    sunDir: THREE.Vector3,
    sunHex: number,
    sunSize: number,
    starAmount: number,
    cloudTintHex: number,
    cloudOpacity: number
  ) {
    const uniforms: Record<string, THREE.IUniform> = {
      uTopColor: { value: new THREE.Color(topHex) },
      uMidColor: { value: new THREE.Color(midHex) },
      uHorizonColor: { value: new THREE.Color(horizonHex) },
      uSunDir: { value: sunDir.clone().normalize() },
      uSunColor: { value: new THREE.Color(sunHex) },
      uSunSize: { value: sunSize },
      uStarAmount: { value: starAmount },
      uCloudTint: { value: new THREE.Color(cloudTintHex) },
      uCloudOpacity: { value: cloudOpacity },
      uTime: { value: 0 },
    };
    this.skyUniforms = uniforms;

    const skyMat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunSize;
        uniform float uStarAmount;
        uniform vec3 uCloudTint;
        uniform float uCloudOpacity;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise2(p);
            p *= 2.02;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.24, 0.88, h));

          // Subtle Rayleigh-inspired horizon warmth + restrained Mie scattering (zero bloom washout)
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float horizonBand = pow(1.0 - h, 4.5);
          col = mix(col, mix(uHorizonColor, uSunColor, 0.16), horizonBand * 0.14 * (0.45 + 0.55 * sunDot));
          float glow = pow(sunDot, 16.0) * 0.14 + pow(sunDot, 128.0) * 0.24;
          float disc = smoothstep(uSunSize - 0.0025, uSunSize + 0.001, sunDot);
          col += uSunColor * (glow + disc * 0.72);

          // Dual-layer drifting clouds with soft shading & restrained rim tint
          if (dir.y > 0.03 && uCloudOpacity > 0.01) {
            vec2 uv = dir.xz / (dir.y + 0.16) * 1.3 + vec2(uTime * 0.016, uTime * 0.005);
            vec2 uv2 = dir.xz / (dir.y + 0.28) * 2.1 - vec2(uTime * 0.008, uTime * 0.003);
            float n1 = fbm(uv);
            float n2 = fbm(uv2);
            float density = n1 * 0.72 + n2 * 0.28;
            float cloud = smoothstep(0.47, 0.79, density) * smoothstep(0.03, 0.22, dir.y);
            float sunSample = fbm(uv + normalize(uSunDir.xz + vec2(0.001)) * 0.18);
            float rimLight = clamp((density - sunSample) * 2.2 + 0.52, 0.0, 1.0);
            vec3 shadeCol = uCloudTint * 0.74;
            vec3 litCloud = mix(shadeCol, mix(uCloudTint, uSunColor, 0.18 + pow(sunDot, 4.0) * 0.2), rimLight);
            col = mix(col, litCloud, cloud * uCloudOpacity);
          }

          // Twinkling starfield for night / mela twilight
          if (uStarAmount > 0.01 && dir.y > 0.08) {
            vec2 starUv = floor((dir.xz / (dir.y + 0.35)) * 180.0);
            float s = hash21(starUv);
            if (s > 0.992) {
              float tw = 0.55 + 0.45 * sin(uTime * 2.4 + s * 628.0);
              col += vec3(0.95, 0.97, 1.0) * tw * uStarAmount * smoothstep(0.08, 0.45, dir.y);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyDomeMesh = new THREE.Mesh(new THREE.SphereGeometry(720, 32, 20), skyMat);
    this.skyDomeMesh.frustumCulled = false;
    this.scene.add(this.skyDomeMesh);
  }

  private applyQualityLightingBoost(): void {
    const isHigh = this.graphicsQuality === 'high';
    const isNight = this.mode === 'night';
    const isMela = this.mode === 'mela';
    const isRainy = this.mode === 'rainy';
    const baseEnv = isMela ? 0.45 : isRainy || isNight ? 0.42 : this.mode === 'village' ? 0.38 : 0.42;
    const baseExp = isNight ? 1.0 : isMela ? 0.98 : isRainy ? 0.92 : this.mode === 'village' ? 0.95 : 0.96;
    const baseRim = isRainy || this.mode === 'village' ? 0.2 : 0.24;

    this.scene.environmentIntensity = isHigh ? baseEnv * 1.42 : baseEnv;
    this.renderer.toneMappingExposure = isHigh ? baseExp + 0.045 : baseExp;
    if (this.dirLight) {
      this.dirLight.intensity = isHigh ? this.baseDirIntensity * 1.16 : this.baseDirIntensity;
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = isHigh ? this.baseHemiIntensity * 1.06 : this.baseHemiIntensity;
    }
    if (this.rimLight) {
      this.rimLight.intensity = isHigh ? baseRim * 1.65 : baseRim;
    }
  }

  private initLightsAndSky() {
    let skyHemi = 0xc2def7;
    let groundHemi = 0x5c5347;
    let fogCol = 0xbad4eb;
    let fogDensity = 0.0014;
    let dirColor = 0xfff8eb;
    let rimColor = 0xb8d4f2;
    let rimIntensity = 0.24;
    this.baseDirIntensity = 1.35;
    this.baseHemiIntensity = 0.58;
    this.sunOffsetVec.set(60, 74, 48);
    this.renderer.toneMappingExposure = 0.96;
    this.scene.environmentIntensity = 0.42;

    let skyTop = 0x1e5696;
    let skyMid = 0x4f91c9;
    let skyHor = 0xc6dcf0;
    let sunHex = 0xfff4d6;
    let sunSize = 0.9978;
    let starAmt = 0.0;
    let cloudTint = 0xebeff2;
    let cloudOp = 0.4;

    if (this.mode === 'village') {
      skyHemi = 0xc4ddd1;
      groundHemi = 0x3f472d;
      fogCol = 0xc8ded2;
      fogDensity = 0.001;
      dirColor = 0xfff4d9;
      rimColor = 0xa8d4ed;
      rimIntensity = 0.2;
      this.baseDirIntensity = 1.42;
      this.baseHemiIntensity = 0.52;
      this.sunOffsetVec.set(64, 62, 52);
      this.renderer.toneMappingExposure = 0.95;
      this.scene.environmentIntensity = 0.38;
      skyTop = 0x266aa6;
      skyMid = 0x62a3d4;
      skyHor = 0xd2e4e8;
      sunHex = 0xfff0c8;
      cloudOp = 0.36;
    } else if (this.mode === 'night') {
      skyHemi = 0x354978;
      groundHemi = 0x151b26;
      fogCol = 0x0c1424;
      fogDensity = 0.0028;
      dirColor = 0xb6cefa;
      rimColor = 0x8fb3e8;
      rimIntensity = 0.24;
      this.baseDirIntensity = 0.72;
      this.baseHemiIntensity = 0.42;
      this.sunOffsetVec.set(-48, 66, -54);
      this.renderer.toneMappingExposure = 1.0;
      this.scene.environmentIntensity = 0.42;
      skyTop = 0x050a18;
      skyMid = 0x112040;
      skyHor = 0x233354;
      sunHex = 0xdbeafe;
      sunSize = 0.9985;
      starAmt = 0.92;
      cloudTint = 0x243045;
      cloudOp = 0.24;
    } else if (this.mode === 'rainy') {
      skyHemi = 0x7991a6;
      groundHemi = 0x243824;
      fogCol = 0x4b5e6b;
      fogDensity = 0.0022;
      dirColor = 0xd8e4f0;
      rimColor = 0x7fb4d9;
      rimIntensity = 0.2;
      this.baseDirIntensity = 0.82;
      this.baseHemiIntensity = 0.56;
      this.sunOffsetVec.set(42, 72, 34);
      this.renderer.toneMappingExposure = 0.92;
      this.scene.environmentIntensity = 0.42;
      skyTop = 0x22303d;
      skyMid = 0x415363;
      skyHor = 0x627382;
      sunHex = 0xc2d0de;
      sunSize = 0.9999;
      cloudTint = 0x354352;
      cloudOp = 0.72;
    } else if (this.mode === 'mela') {
      skyHemi = 0x4e6796;
      groundHemi = 0x2d2824;
      fogCol = 0x1b243b;
      fogDensity = 0.002;
      dirColor = 0xffe9c7;
      rimColor = 0x9ec0e6;
      rimIntensity = 0.24;
      this.baseDirIntensity = 1.08;
      this.baseHemiIntensity = 0.52;
      this.sunOffsetVec.set(52, 54, -56);
      this.renderer.toneMappingExposure = 0.98;
      this.scene.environmentIntensity = 0.45;
      skyTop = 0x0d1730;
      skyMid = 0x1d2f54;
      skyHor = 0x465269;
      sunHex = 0xf5d6a6;
      sunSize = 0.9982;
      starAmt = 0.72;
      cloudTint = 0x2c3b54;
      cloudOp = 0.34;
    }

    this.scene.background = new THREE.Color(fogCol);
    this.scene.fog = new THREE.FogExp2(fogCol, fogDensity);
    this.buildSkyDome(skyTop, skyMid, skyHor, this.sunOffsetVec, sunHex, sunSize, starAmt, cloudTint, cloudOp);

    // 3-Point Cinematic Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(skyHemi, groundHemi, this.baseHemiIntensity);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(dirColor, this.baseDirIntensity);
    this.dirLight.position.copy(this.sunOffsetVec);
    this.scene.add(this.dirLight.target);
    this.scene.add(this.dirLight);

    const shPreset = GRAPHICS_PRESETS[this.graphicsQuality];
    if (!this.isSoftwareGl && shPreset.shadowsEnabled) {
      const shSize = this.isMobileDevice
        ? Math.min(shPreset.shadowMapSize, this.graphicsQuality === 'high' ? 1536 : 1024)
        : shPreset.shadowMapSize;
      this.dirLight.castShadow = true;
      this.dirLight.shadow.mapSize.set(shSize, shSize);
      const sd = shPreset.shadowFrustum;
      this.dirLight.shadow.camera.left = -sd;
      this.dirLight.shadow.camera.right = sd;
      this.dirLight.shadow.camera.top = sd;
      this.dirLight.shadow.camera.bottom = -sd;
      this.dirLight.shadow.camera.near = 10;
      this.dirLight.shadow.camera.far = 220;
      this.dirLight.shadow.bias = -0.00045;
      this.dirLight.shadow.normalBias = this.graphicsQuality === 'high' ? 0.02 : 0.025;
      this.dirLight.shadow.radius = this.graphicsQuality === 'high' ? 2.15 : shPreset.shadowRadius;
    }

    this.rimLight = new THREE.DirectionalLight(rimColor, rimIntensity);
    this.rimLight.position.set(-this.sunOffsetVec.x, 42, -this.sunOffsetVec.z);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);
    this.applyQualityLightingBoost();

    // Extended PBR Ground Plane melting smoothly into horizon fog
    const groundGeo = new THREE.PlaneGeometry(this.mapBound * 4.5, this.mapBound * 4.5, 1, 1);
    const groundPBR =
      this.mode === 'village'
        ? getGrassPBR()
        : this.mode === 'rainy'
          ? getRainyWetGrassPBR()
          : this.mode === 'mela'
            ? getMelaPlazaPBR()
            : getPaverPBR();

    const groundMat = new THREE.MeshStandardMaterial({
      map: groundPBR.map,
      normalMap: groundPBR.normalMap,
      normalScale: new THREE.Vector2(
        this.mode === 'rainy' ? 1.15 : this.mode === 'village' ? 0.92 : 0.95,
        this.mode === 'rainy' ? 1.15 : this.mode === 'village' ? 0.92 : 0.95
      ),
      roughnessMap: groundPBR.roughnessMap,
      roughness: 1.0,
      metalness: this.mode === 'rainy' ? 0.03 : 0.0,
      envMapIntensity: this.mode === 'rainy' ? 0.42 : this.mode === 'village' ? 0.18 : 0.4,
    });
    applyGroundMacroNoise(groundMat, this.mode, this.graphicsQuality);
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    this.rainStreaks = null;
    this.rainDropMeta = null;
    if (this.mode === 'rainy') {
      // Photorealistic custom-GLSL tapered raindrop streaks (wispy upper tail -> bright falling droplet tip)
      const streakCount = this.graphicsQuality === 'low' ? 1050 : this.graphicsQuality === 'medium' ? 1650 : 2300;
      const streakGeo = new THREE.BufferGeometry();
      const streakPos = new Float32Array(streakCount * 6);
      const dropEnd = new Float32Array(streakCount * 2);
      const dropSeed = new Float32Array(streakCount * 2);
      const meta = new Float32Array(streakCount * 4);
      for (let i = 0; i < streakCount; i++) {
        const rx = (Math.random() - 0.5) * 118;
        const ry = Math.random() * 42;
        const rz = (Math.random() - 0.5) * 118;
        const len = 1.25 + Math.random() * 1.45;
        const speed = 38 + Math.random() * 20;
        const slantX = -(0.16 + Math.random() * 0.1) * len;
        const slantZ = -(0.08 + Math.random() * 0.06) * len;
        const seed = 0.42 + Math.random() * 0.58;

        streakPos[i * 6] = rx;
        streakPos[i * 6 + 1] = ry;
        streakPos[i * 6 + 2] = rz;
        streakPos[i * 6 + 3] = rx + slantX;
        streakPos[i * 6 + 4] = ry - len;
        streakPos[i * 6 + 5] = rz + slantZ;

        dropEnd[i * 2] = 0.0; // Top wispy tail
        dropEnd[i * 2 + 1] = 1.0; // Bottom raindrop head
        dropSeed[i * 2] = seed;
        dropSeed[i * 2 + 1] = seed;

        meta[i * 4] = speed;
        meta[i * 4 + 1] = len;
        meta[i * 4 + 2] = slantX;
        meta[i * 4 + 3] = slantZ;
      }
      streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
      streakGeo.setAttribute('aDropEnd', new THREE.BufferAttribute(dropEnd, 1));
      streakGeo.setAttribute('aDropSeed', new THREE.BufferAttribute(dropSeed, 1));
      const streakMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `
          attribute float aDropEnd;
          attribute float aDropSeed;
          varying float vEnd;
          varying float vSeed;
          void main() {
            vEnd = aDropEnd;
            vSeed = aDropSeed;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying float vEnd;
          varying float vSeed;
          void main() {
            float alpha = pow(vEnd, 1.5) * 0.56 * vSeed;
            vec3 col = mix(vec3(0.72, 0.86, 0.96), vec3(0.92, 0.97, 1.0), smoothstep(0.65, 1.0, vEnd));
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });
      this.rainStreaks = new THREE.LineSegments(streakGeo, streakMat);
      this.rainStreaks.frustumCulled = false;
      this.rainStreaks.renderOrder = 6;
      this.rainDropMeta = meta;
      this.scene.add(this.rainStreaks);
    } else {
      // Subtle floating golden dust motes / evening fireflies for atmospheric depth
      const moteCount = this.mode === 'night' || this.mode === 'mela' ? 140 : 110;
      const moteGeo = new THREE.BufferGeometry();
      const motePos = new Float32Array(moteCount * 3);
      for (let i = 0; i < moteCount; i++) {
        motePos[i * 3] = (Math.random() - 0.5) * 140;
        motePos[i * 3 + 1] = 1.5 + Math.random() * 18;
        motePos[i * 3 + 2] = (Math.random() - 0.5) * 140;
      }
      moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
      const moteMat = new THREE.PointsMaterial({
        color: this.mode === 'mela' ? 0xfde047 : this.mode === 'night' ? 0xfef08a : 0xfff7ed,
        size: this.mode === 'night' || this.mode === 'mela' ? 0.34 : 0.22,
        transparent: true,
        opacity: this.mode === 'night' || this.mode === 'mela' ? 0.68 : 0.42,
        depthWrite: false,
      });
      this.ambientMotes = new THREE.Points(moteGeo, moteMat);
      this.scene.add(this.ambientMotes);
    }

    this.buildPerimeterBarriers();
  }

  private getOrCreateWaterRippleTexture(): THREE.CanvasTexture {
    if (this.waterRippleTex) return this.waterRippleTex;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      // Outer crisp translucent water crest ring
      const gOuter = ctx.createRadialGradient(64, 64, 38, 64, 64, 62);
      gOuter.addColorStop(0.0, 'rgba(224, 242, 254, 0)');
      gOuter.addColorStop(0.45, 'rgba(224, 242, 254, 0.72)');
      gOuter.addColorStop(0.65, 'rgba(255, 255, 255, 0.92)');
      gOuter.addColorStop(0.85, 'rgba(186, 230, 253, 0.45)');
      gOuter.addColorStop(1.0, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = gOuter;
      ctx.fillRect(0, 0, 128, 128);
      // Inner secondary wave ring
      const gInner = ctx.createRadialGradient(64, 64, 18, 64, 64, 36);
      gInner.addColorStop(0.0, 'rgba(224, 242, 254, 0)');
      gInner.addColorStop(0.5, 'rgba(186, 230, 253, 0.58)');
      gInner.addColorStop(1.0, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = gInner;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.waterRippleTex = tex;
    return tex;
  }

  private initFxObjects() {
    this.particleGroup = new THREE.Group();
    const softTex = getSoftParticleTexture();
    const sparkGeo = new THREE.PlaneGeometry(0.65, 0.65);
    this.particlePoolCap = GRAPHICS_PRESETS[this.graphicsQuality].particlePoolSize;
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: softTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(sparkGeo, sparkMat, this.particlePoolCap);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;
    const initCol = new THREE.Color(0xffffff);
    for (let i = 0; i < this.particlePoolCap; i++) {
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
      inst.setColorAt(i, initCol);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.count = 0;
    this.particleInst = inst;
    this.particleGroup.add(inst);
    this.scene.add(this.particleGroup);

    // Pre-pooled concentric interactive water ripple surface discs
    const rippleTex = this.getOrCreateWaterRippleTexture();
    const rippleGeo = new THREE.PlaneGeometry(1.0, 1.0);
    rippleGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 28; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        map: rippleTex,
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const rm = new THREE.Mesh(rippleGeo, rMat);
      rm.visible = false;
      rm.renderOrder = 4;
      this.scene.add(rm);
      this.waterRipplePool.push({
        mesh: rm,
        active: false,
        life: 0,
        maxLife: 0.9,
        maxScale: 4.5,
        vx: 0,
        vz: 0,
      });
    }

    // Expanding ground/air shockwave ring pool for hits, LPG & masala bomb blasts
    const ringGeo = new THREE.RingGeometry(0.75, 1.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const rm = new THREE.Mesh(ringGeo, ringMat);
      rm.visible = false;
      this.scene.add(rm);
      this.shockwavePool.push({ mesh: rm, active: false, life: 0, maxLife: 0.45, maxScale: 4 });
    }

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

  private spawnWaterRippleRing(
    x: number,
    y: number,
    z: number,
    maxScale: number,
    maxLife: number,
    vx: number = 0,
    vz: number = 0,
    delay: number = 0
  ) {
    let slot = this.waterRipplePool.find((r) => !r.active);
    if (!slot) {
      // Recycle oldest active ripple
      slot = this.waterRipplePool.reduce((best, cur) => (cur.life > best.life ? cur : best), this.waterRipplePool[0]);
    }
    if (!slot) return;
    slot.active = true;
    slot.life = -delay;
    slot.maxLife = maxLife;
    slot.maxScale = maxScale;
    slot.vx = vx;
    slot.vz = vz;
    slot.mesh.position.set(x, y + 0.032, z);
    slot.mesh.scale.setScalar(0.35);
    slot.mesh.visible = delay <= 0;
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.opacity = delay <= 0 ? 0.82 : 0;
  }

  public spawnWaterSplash(
    x: number,
    surfaceY: number,
    z: number,
    intensity: number = 1.0,
    flowX: number = 0,
    flowZ: number = 0,
    playAudio: boolean = true
  ) {
    // 1. Trigger interactive GPU vertex + normal + foam ripple wave on the water surface shader
    const slot = this.sharedSplashHits.value[this.splashHitSlot % 4];
    slot.set(x, z, this.sharedWaterTime.value, Math.max(0.35, Math.min(1.8, intensity)));
    this.splashHitSlot++;

    // 2. Spawn concentric expanding surface ripple rings that drift downstream in canals
    const ringCount = intensity >= 1.2 ? 3 : intensity >= 0.7 ? 2 : 1;
    const rMax = 2.6 + intensity * 2.4;
    for (let r = 0; r < ringCount; r++) {
      this.spawnWaterRippleRing(
        x,
        surfaceY,
        z,
        rMax * (1.0 - r * 0.16),
        0.78 + r * 0.22 + intensity * 0.2,
        flowX * 0.55,
        flowZ * 0.55,
        r * 0.09
      );
    }

    // 3. Ballistic water droplet fountain plume + stream-advected spray mist
    const dropCount = Math.min(20, Math.round(7 + intensity * 8));
    for (let d = 0; d < dropCount; d++) {
      if (this.particles.length >= this.particlePoolCap) break;
      const ang = (d / dropCount) * Math.PI * 2 + Math.random() * 0.45;
      const radial = (1.6 + Math.random() * 3.8) * Math.sqrt(intensity);
      this.particles.push({
        x: x + Math.cos(ang) * 0.18,
        y: surfaceY + 0.1,
        z: z + Math.sin(ang) * 0.18,
        vx: Math.cos(ang) * radial + flowX * 0.65,
        vy: (3.2 + Math.random() * 4.6) * Math.min(1.45, 0.72 + intensity * 0.45),
        vz: Math.sin(ang) * radial + flowZ * 0.65,
        color: d % 3 === 0 ? '#ffffff' : d % 2 === 0 ? '#e0f2fe' : '#7dd3fc',
        size: (0.14 + Math.random() * 0.16) * Math.min(1.3, 0.8 + intensity * 0.3),
        life: 0,
        maxLife: 0.36 + Math.random() * 0.28,
        gravity: 16.5,
      });
    }

    if (playAudio) {
      soundManager.playWaterSplash(intensity);
    }
  }

  public spawnShockwaveRing(x: number, y: number, z: number, color: string, maxScale: number = 4.5, maxLife: number = 0.42) {
    const slot = this.shockwavePool.find((s) => !s.active);
    if (!slot) return;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.maxScale = maxScale;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, Math.max(0.18, y), z);
    slot.mesh.scale.setScalar(0.35);
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.set(color);
    mat.opacity = 0.85;
  }

  private buildPerimeterBarriers() {
    const bound = this.mapBound;
    const span = bound * 2;
    const fN = createPerimeterFence(span); fN.position.set(0, 0, -bound); this.scene.add(fN);
    const fS = createPerimeterFence(span); fS.position.set(0, 0, bound); this.scene.add(fS);
    const fE = createPerimeterFence(span); fE.position.set(bound, 0, 0); fE.rotation.y = Math.PI / 2; this.scene.add(fE);
    const fW = createPerimeterFence(span); fW.position.set(-bound, 0, 0); fW.rotation.y = Math.PI / 2; this.scene.add(fW);

    // Rich perimeter treeline showcasing diverse Indian trees (only 1 Banyan per 12 spots so greenery looks natural & varied!)
    const borderPalette: Array<FruitTreeKind | 'banyan'> = [
      'aam', 'neem', 'ashoka', 'peepal', 'kela', 'nariyal',
      'amrood', 'neem', 'litchi', 'ashoka', 'jamun', 'banyan',
    ];
    const spawnBorderTree = (idx: number, x: number, z: number, baseScale: number, rotY: number) => {
      const kind = borderPalette[idx % borderPalette.length];
      const sc = kind === 'kela' ? baseScale * 1.15 : kind === 'ashoka' ? baseScale * 1.05 : baseScale;
      const t = kind === 'banyan' ? createCartoonBanyanTree(sc) : createFruitTree(kind, sc);
      t.position.set(x, 0, z);
      t.rotation.y = rotY;
      this.scene.add(t);
    };
    const step = bound > 150 ? 46 : 34;
    let bIdx = 0;
    for (let pos = -bound; pos <= bound; pos += step) {
      const s1 = 0.78 + ((Math.abs(pos) % 5) * 0.09);
      const s2 = 0.82 + ((Math.abs(pos + 17) % 4) * 0.1);
      const s3 = 0.76 + ((Math.abs(pos + 29) % 5) * 0.095);
      const s4 = 0.84 + ((Math.abs(pos + 41) % 4) * 0.1);
      spawnBorderTree(bIdx++, pos, -bound - 4, s1, pos * 0.73);
      spawnBorderTree(bIdx++, pos, bound + 4, s2, pos * 1.19 + 1.1);
      spawnBorderTree(bIdx++, -bound - 4, pos, s3, pos * 0.91 + 2.2);
      spawnBorderTree(bIdx++, bound + 4, pos, s4, pos * 1.37 + 0.5);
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
      { id: 'break_dance', name: 'Break Dance', hindiName: 'ब्रेक डांस', x: -86, z: -44, icon: '🪩', description: 'Tez ghoomne wala tilted disc jhula!' },
      { id: 'dragon', name: 'Dragon Coaster', hindiName: 'ड्रैगन ट्रेन', x: -86, z: -86, icon: '🐉', description: 'Oonchi neechi patari par Dragon Train!' },
      { id: 'disco', name: 'Disco Ride', hindiName: 'डिस्को झूला', x: -46, z: -86, icon: '🎶', description: 'U-shape track par spinning disco!' },
      { id: 'bouncy_castle', name: 'Bouncy Castle', hindiName: 'जंपिंग झूला', x: -18, z: -88, icon: '🏰', description: 'Bacchon ka hawa wala bouncy fort!' },
      { id: 'ranger', name: 'Ranger Frisbee', hindiName: 'रेंजर / फ्रिसबी', x: 86, z: -44, icon: '🛸', description: 'Aasmaan chhoone wala pendulum!' },
      { id: 'drop_tower', name: 'Drop Tower', hindiName: 'टावर झूला', x: 86, z: -86, icon: '🗼', description: '24m sky tower free-fall thrill!' },
      { id: 'haunted', name: 'Bhoot Bangla', hindiName: 'भूत बंगला', x: 46, z: -86, icon: '👻', description: 'Mirror maze aur ghoomte bhoot!' },
      { id: 'wave_swinger', name: 'Hawa Jhula', hindiName: 'हवा झूला', x: -86, z: 44, icon: '🎐', description: 'Oonchi uran wali swing chairs!' },
      { id: 'octopus', name: 'Octopus Ride', hindiName: 'ऑक्टोपस झूला', x: -86, z: 86, icon: '🐙', description: '6 arms par uchhalta Monster Octopus!' },
      { id: 'toy_train', name: 'Chhoti Railgadi', hindiName: 'छोटी रेलगाड़ी', x: -46, z: 86, icon: '🚂', description: 'Chhuk-chhuk karti Mela toy train!' },
      { id: 'tora_tora', name: 'Tora-Tora', hindiName: 'टोरा-टोरा', x: 86, z: 44, icon: '🌀', description: 'High-speed banking twin cages!' },
      { id: 'bumper_cars', name: 'Bumper Cars', hindiName: 'डांसिंग कार', x: 86, z: 86, icon: '🏎️', description: 'Takkar aur dance wali dodgem cars!' },
      { id: 'heli_ride', name: 'Mini Helicopter', hindiName: 'हेलीकॉप्टर झूला', x: 46, z: 86, icon: '🚁', description: 'Upar neeche udta kiddie helicopter!' },
      { id: 'mithai', name: 'Mithai Bazaar', hindiName: 'मिठाई बाज़ार', x: 0, z: -26, icon: '🥨', description: 'Jalebi, Gulab Jamun, Rasgulla, Barfi!' },
      { id: 'activities', name: 'Khel Tamasha', hindiName: 'खेल तमाशा', x: 0, z: 32, icon: '🎈', description: 'Balloon Shoot, Ring Toss & Magic Show!' },
      { id: 'jalebi', name: 'Jalebi Corner', hindiName: 'जलेबी कॉर्नर', x: -18, z: -28, icon: '🟠', description: 'Garama garam desi jalebi!' },
      { id: 'gulab', name: 'Gulab Jamun', hindiName: 'गुलाब जामुन', x: 18, z: -28, icon: '🍯', description: 'Meethe garam gulab jamun!' },
      { id: 'rasgulla', name: 'Rasgulla Gate', hindiName: 'रसगुल्ला गेट', x: -18, z: -56, icon: '🍡', description: 'Spongy rasgulla & barfi lane' },
      { id: 'chaat', name: 'Chaat Gali', hindiName: 'चाट गली', x: -78, z: -16, icon: '🌶️', description: 'Tikhi pani puri & aloo tikki' },
      { id: 'kulfi', name: 'Kulfi Point', hindiName: 'कुल्फी पॉइंट', x: 78, z: -16, icon: '🍦', description: 'Matka malai kulfi adda' },
      { id: 'balloon_booth', name: 'Balloon Shoot', hindiName: 'गुब्बारा शूट', x: -18, z: 32, icon: '🎯', description: 'Gubbare phodo aur score kamao!' },
      { id: 'ring_toss', name: 'Ring Toss', hindiName: 'रिंग टॉस', x: 18, z: 32, icon: '⭕', description: 'Kismat aazmao mela stall' },
      { id: 'magic_show', name: 'Magic Show', hindiName: 'जादू का खेल', x: 0, z: 76, icon: '🎩', description: 'Asli desi jaadugar show!' },
    ];

    // Mela Patterned Plaza Network: Cross Boulevards + Central Chowk Ring + Mid & Outer Square Promenades
    const plazaPBR = getMelaPlazaPBR();
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xf2ece4,
      map: plazaPBR.map,
      normalMap: plazaPBR.normalMap,
      roughnessMap: plazaPBR.roughnessMap,
      roughness: 0.92,
      metalness: 0.03,
    });
    const carpetMat = new THREE.MeshStandardMaterial({ color: 0x9f1239, roughness: 0.84 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9a421, metalness: 0.6, roughness: 0.34 });

    const pNS = new THREE.Mesh(new THREE.PlaneGeometry(16, MAP_BOUND * 2 - 8), plazaMat);
    pNS.rotation.x = -Math.PI / 2; pNS.position.y = 0.025; pNS.receiveShadow = true; this.scene.add(pNS);
    const pEW = new THREE.Mesh(new THREE.PlaneGeometry(MAP_BOUND * 2 - 8, 16), plazaMat);
    pEW.rotation.x = -Math.PI / 2; pEW.position.y = 0.03; pEW.receiveShadow = true; this.scene.add(pEW);

    // Festive Magenta-Gold Runner Strips along Main Boulevards
    const rNS = new THREE.Mesh(new THREE.PlaneGeometry(4.2, MAP_BOUND * 2 - 20), carpetMat);
    rNS.rotation.x = -Math.PI / 2; rNS.position.y = 0.035; this.scene.add(rNS);
    const rEW = new THREE.Mesh(new THREE.PlaneGeometry(MAP_BOUND * 2 - 20, 4.2), carpetMat);
    rEW.rotation.x = -Math.PI / 2; rEW.position.y = 0.036; this.scene.add(rEW);

    // Mid Square Promenade Ring (x = ±65, z = ±65) cleanly between inner & outer rides
    [
      { w: 10, d: 140, x: -65, z: 0 },
      { w: 10, d: 140, x: 65, z: 0 },
      { w: 140, d: 10, x: 0, z: -65 },
      { w: 140, d: 10, x: 0, z: 65 },
    ].forEach((seg, idx) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(seg.w, seg.d), plazaMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(seg.x, 0.028 + idx * 0.001, seg.z);
      m.receiveShadow = true;
      this.scene.add(m);
      const trim = new THREE.Mesh(
        new THREE.PlaneGeometry(seg.w > seg.d ? seg.w : 1.4, seg.d > seg.w ? seg.d : 1.4),
        trimMat
      );
      trim.rotation.x = -Math.PI / 2;
      trim.position.set(seg.x, 0.034 + idx * 0.001, seg.z);
      this.scene.add(trim);
    });

    // Outer Festival Perimeter Promenade Loop (±112)
    [
      { w: 8, d: 232, x: -112, z: 0 },
      { w: 8, d: 232, x: 112, z: 0 },
      { w: 232, d: 8, x: 0, z: -112 },
      { w: 232, d: 8, x: 0, z: 112 },
    ].forEach((seg, idx) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(seg.w, seg.d), plazaMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(seg.x, 0.024 + idx * 0.001, seg.z);
      m.receiveShadow = true;
      this.scene.add(m);
    });

    // Central Circular Chowk Ring + Festive Gold Trim
    const centerPlaza = new THREE.Mesh(new THREE.RingGeometry(11.5, 20.5, 48), plazaMat);
    centerPlaza.rotation.x = -Math.PI / 2; centerPlaza.position.y = 0.038; centerPlaza.receiveShadow = true; this.scene.add(centerPlaza);
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(13, 15.5, 48), trimMat);
    centerRing.rotation.x = -Math.PI / 2; centerRing.position.y = 0.042; centerRing.receiveShadow = true; this.scene.add(centerRing);

    // 4 Festive Entrance Arches (register individual pillar poles so actors walk cleanly through the arch!)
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
      const px = Math.cos(a.r) * 5.2;
      const pz = -Math.sin(a.r) * 5.2;
      this.registerObstacle('pole', a.x + px, 0, a.z + pz, 0.75, 0, 8.2);
      this.registerObstacle('pole', a.x - px, 0, a.z - pz, 0.75, 0, 8.2);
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

    // 4. Maut Ka Kuan (Well of Death — 2 Stunt Cars + 2 Stunt Bikes!)
    const maut = createMautKaKuan();
    maut.group.position.set(46, 0, 44);
    this.scene.add(maut.group);
    this.registerObstacle('house', 46, 0, 44, 6.2, 0, 11);
    this.melaMaut = { vehicles: maut.vehicles };

    // 5. Break Dance Ride (NW Outer)
    const breakDance = createBreakDanceRide();
    breakDance.group.position.set(-86, 0, -44);
    breakDance.group.rotation.y = Math.PI / 4;
    this.scene.add(breakDance.group);
    this.registerObstacle('house', -86, 0, -44, 7.2, 0, 6);
    this.melaBreakDance = { turntable: breakDance.turntable, clusters: breakDance.clusters, cars: breakDance.cars };

    // 6. Dragon Coaster / Caterpillar Ride (NW Far Corner)
    const dragon = createDragonCoaster();
    dragon.group.position.set(-86, 0, -86);
    dragon.group.rotation.y = Math.PI / 6;
    this.scene.add(dragon.group);
    this.registerObstacle('house', -86, 0, -86, 7.5, 0, 7.2);
    this.melaDragon = { curve: dragon.curve, cars: dragon.cars };

    // 7. Disco Ride (NW North)
    const disco = createDiscoRide();
    disco.group.position.set(-46, 0, -86);
    this.scene.add(disco.group);
    this.registerObstacle('house', -46, 0, -86, 5.4, 0, 9);
    this.melaDisco = { carriage: disco.carriage, disc: disco.disc };

    // 8. Bouncy Castle / Jumping Jhula (North Central West)
    const bouncy = createBouncyCastle();
    bouncy.group.position.set(-18, 0, -88);
    this.scene.add(bouncy.group);
    this.registerObstacle('house', -18, 0, -88, 4.4, 0, 6.2);
    this.melaBouncy = { jumpers: bouncy.jumpers };

    // 9. Ranger / Frisbee Pendulum (NE Outer)
    const ranger = createRangerPendulum();
    ranger.group.position.set(86, 0, -44);
    ranger.group.rotation.y = -Math.PI / 4;
    this.scene.add(ranger.group);
    this.registerObstacle('house', 86, 0, -44, 4.5, 0, 18);
    this.melaRanger = { armPivot: ranger.armPivot, gondolaDisc: ranger.gondolaDisc };

    // 10. Drop Tower / Tower Jhula (NE Far Corner)
    const dropTower = createDropTower();
    dropTower.group.position.set(86, 0, -86);
    dropTower.group.rotation.y = -Math.PI / 5;
    this.scene.add(dropTower.group);
    this.registerObstacle('house', 86, 0, -86, 3.6, 0, 25);
    this.melaDropTower = { carriage: dropTower.carriage };

    // 11. Bhoot Bangla / Mirror Maze / Haunted House (NE North)
    const haunted = createHauntedHouse();
    haunted.group.position.set(46, 0, -86);
    this.scene.add(haunted.group);
    this.registerObstacle('house', 46, 0, -86, 5.6, 0, 12.5);
    this.melaHaunted = { ghosts: haunted.ghosts, eyes: haunted.eyes };

    // 12. Wave Swinger / Hawa Jhula (SW Outer)
    const waveSwinger = createWaveSwinger();
    waveSwinger.group.position.set(-86, 0, 44);
    this.scene.add(waveSwinger.group);
    this.registerObstacle('house', -86, 0, 44, 5.2, 0, 11);
    this.melaWaveSwinger = { canopyGroup: waveSwinger.canopyGroup, chairs: waveSwinger.chairs };

    // 13. Monster / Octopus Ride (SW Far Corner)
    const octopus = createOctopusRide();
    octopus.group.position.set(-86, 0, 86);
    this.scene.add(octopus.group);
    this.registerObstacle('house', -86, 0, 86, 6.8, 0, 6);
    this.melaOctopus = { rotor: octopus.rotor, arms: octopus.arms, pods: octopus.pods };

    // 14. Chhoti Railgadi / Toy Train Loop (SW South)
    const toyTrain = createToyTrainRide();
    toyTrain.group.position.set(-46, 0, 86);
    this.scene.add(toyTrain.group);
    this.registerObstacle('house', -46, 0, 86, 3.5, 0, 4.5);
    this.melaToyTrain = { trainPivot: toyTrain.trainPivot, bogies: toyTrain.bogies };

    // 15. Tora-Tora Ride (SE Outer)
    const toraTora = createToraToraRide();
    toraTora.group.position.set(86, 0, 44);
    toraTora.group.rotation.y = -Math.PI / 4;
    this.scene.add(toraTora.group);
    this.registerObstacle('house', 86, 0, 44, 6.2, 0, 7);
    this.melaToraTora = { rotor: toraTora.rotor, armGroup: toraTora.armGroup };

    // 16. Bumper Cars / Dodgems Pavilion (SE Far Corner)
    const bumperCars = createBumperCarsArena();
    bumperCars.group.position.set(86, 0, 86);
    bumperCars.group.rotation.y = -Math.PI / 5;
    this.scene.add(bumperCars.group);
    this.registerObstacle('house', 86, 0, 86, 7.2, 0, 6.2);
    this.melaBumperCars = { cars: bumperCars.cars };

    // 17. Mini Helicopter / Car Kiddie Ride (SE South)
    const heliRide = createKiddieHelicopterRide();
    heliRide.group.position.set(46, 0, 86);
    this.scene.add(heliRide.group);
    this.registerObstacle('house', 46, 0, 86, 5.2, 0, 5.5);
    this.melaHeli = { rotor: heliRide.rotor, arms: heliRide.arms, blades: heliRide.blades };

    // 6 Authentic Mithai Stalls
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
      this.registerObstacle('stall', st.x, 0, st.z, 2.8, 0, 5.2, undefined, {
        shape: 'box',
        halfW: 2.7,
        halfD: 1.9,
        rotY: st.r,
      });
    });

    // 3 Activity Booths (Balloon Shoot, Ring Toss, Magic Show)
    const activityDefs: Array<{ label: string; kind: 'balloon' | 'ring' | 'magic'; x: number; z: number; r: number }> = [
      { label: 'BALLOON SHOOT', kind: 'balloon', x: -18, z: 32, r: Math.PI - 0.3 },
      { label: 'RING TOSS', kind: 'ring', x: 18, z: 32, r: Math.PI + 0.3 },
      { label: 'MAGIC SHOW', kind: 'magic', x: 0, z: 76, r: Math.PI },
    ];
    activityDefs.forEach((ab) => {
      const booth = createMelaActivityBooth(ab.label, ab.kind);
      booth.position.set(ab.x, 0, ab.z);
      booth.rotation.y = ab.r;
      this.scene.add(booth);
      this.registerObstacle('stall', ab.x, 0, ab.z, 3.0, 0, 5.8, undefined, {
        shape: 'box',
        halfW: 2.9,
        halfD: 2.1,
        rotY: ab.r,
      });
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
      { id: 'mandir_city', name: 'Shanti Mandir', hindiName: 'शांति मंदिर', x: 34, z: 49, icon: '🛕', description: 'Mohalla mandir & courtyard' },
      { id: 'nehar_park', name: 'Nehru Park', hindiName: 'नेहरू पार्क', x: -34, z: 49, icon: '🏞️', description: 'Fountain, benches & baithak!' },
    ];

    const asphaltPBR = getAsphaltPBR();
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltPBR.map,
      normalMap: asphaltPBR.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: asphaltPBR.roughnessMap,
      roughness: 1.0,
      metalness: this.mode === 'night' ? 0.14 : 0.05,
    });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.62 });
    const zebraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const islandGreenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.88 });
    const goldAccentMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.72, roughness: 0.3 });

    const addRoad = (w: number, d: number, x: number, z: number, vertical: boolean) => {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(x, 0.025, z);
      road.receiveShadow = true;
      this.scene.add(road);

      // Subtle raised sidewalk curb borders along main avenues
      const curbGeo = vertical ? new THREE.BoxGeometry(0.55, 0.16, d) : new THREE.BoxGeometry(w, 0.16, 0.55);
      [-1, 1].forEach((side) => {
        const curb = new THREE.Mesh(curbGeo, curbMat);
        curb.position.set(
          vertical ? x + side * (w * 0.5 + 0.25) : x,
          0.08,
          vertical ? z : z + side * (d * 0.5 + 0.25)
        );
        curb.receiveShadow = true;
        this.scene.add(curb);
      });

      const stripeCount = Math.floor((vertical ? d : w) / 16);
      for (let i = 0; i < stripeCount; i++) {
        const offset = -((vertical ? d : w) / 2) + 8 + i * 16;
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(vertical ? 0.4 : 4.2, vertical ? 4.2 : 0.4), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(vertical ? x : x + offset, 0.036, vertical ? z + offset : z);
        this.scene.add(stripe);
      }
    };

    const addZebraCrosswalk = (cx: number, cz: number, horizontalStripes: boolean, span: number = 12) => {
      for (let s = -2; s <= 2; s++) {
        const bar = new THREE.Mesh(
          new THREE.PlaneGeometry(horizontalStripes ? 3.2 : 1.0, horizontalStripes ? 1.0 : 3.2),
          zebraMat
        );
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(
          cx + (horizontalStripes ? 0 : s * (span / 5.2)),
          0.038,
          cz + (horizontalStripes ? s * (span / 5.2) : 0)
        );
        this.scene.add(bar);
      }
    };

    // Main Avenues + Secondary Grid + Outer Perimeter Ring Avenue
    addRoad(14, MAP_BOUND * 2 - 4, 0, 0, true);
    addRoad(MAP_BOUND * 2 - 4, 14, 0, 0, false);
    addRoad(10, MAP_BOUND * 2 - 4, -64, 0, true);
    addRoad(10, MAP_BOUND * 2 - 4, 64, 0, true);
    addRoad(MAP_BOUND * 2 - 4, 10, 0, -64, false);
    addRoad(MAP_BOUND * 2 - 4, 10, 0, 64, false);
    addRoad(9, 236, -114, 0, true);
    addRoad(9, 236, 114, 0, true);
    addRoad(236, 9, 0, -114, false);
    addRoad(236, 9, 0, 114, false);

    // Grand Central Circular Chowk Roundabout + Rotary Garden Island
    const chowkRoad = new THREE.Mesh(new THREE.RingGeometry(11.5, 25.5, 48), roadMat);
    chowkRoad.rotation.x = -Math.PI / 2; chowkRoad.position.y = 0.032; chowkRoad.receiveShadow = true; this.scene.add(chowkRoad);
    const chowkLane = new THREE.Mesh(new THREE.RingGeometry(18.2, 18.65, 48), stripeMat);
    chowkLane.rotation.x = -Math.PI / 2; chowkLane.position.y = 0.04; this.scene.add(chowkLane);

    const chowkIsland = new THREE.Mesh(new THREE.CylinderGeometry(11.2, 11.8, 0.34, 36), curbMat);
    chowkIsland.position.y = 0.17; chowkIsland.receiveShadow = true; this.scene.add(chowkIsland);
    const chowkGrass = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 10.2, 0.38, 36), islandGreenMat);
    chowkGrass.position.y = 0.2; chowkGrass.receiveShadow = true; this.scene.add(chowkGrass);
    const chowkPillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 3.6, 12), curbMat);
    chowkPillar.position.y = 1.9; chowkPillar.castShadow = true; this.scene.add(chowkPillar);
    const chowkTop = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), goldAccentMat);
    chowkTop.position.y = 4.1; chowkTop.castShadow = true; this.scene.add(chowkTop);
    this.registerObstacle('house', 0, 0, 0, 3.6, 0, 4.8);

    // Zebra Crosswalks around Central Chowk
    addZebraCrosswalk(0, -27.5, false, 12);
    addZebraCrosswalk(0, 27.5, false, 12);
    addZebraCrosswalk(-27.5, 0, true, 12);
    addZebraCrosswalk(27.5, 0, true, 12);

    // 4 Secondary Roundabout Plazas at (±64, ±64)
    [
      [-64, -64],
      [64, -64],
      [-64, 64],
      [64, 64],
    ].forEach(([rx, rz]) => {
      const rRing = new THREE.Mesh(new THREE.RingGeometry(4.6, 13.5, 32), roadMat);
      rRing.rotation.x = -Math.PI / 2; rRing.position.set(rx, 0.032, rz); rRing.receiveShadow = true; this.scene.add(rRing);
      const rLane = new THREE.Mesh(new THREE.RingGeometry(9.0, 9.35, 32), stripeMat);
      rLane.rotation.x = -Math.PI / 2; rLane.position.set(rx, 0.04, rz); this.scene.add(rLane);
      const rIs = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.8, 0.3, 24), curbMat);
      rIs.position.set(rx, 0.15, rz); this.scene.add(rIs);
      const rGrass = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 0.34, 24), islandGreenMat);
      rGrass.position.set(rx, 0.18, rz); this.scene.add(rGrass);
      this.registerObstacle('wall', rx, 0, rz, 4.2, 0, 1.4);
      addZebraCrosswalk(rx, rz - 15, false, 9);
      addZebraCrosswalk(rx, rz + 15, false, 9);
    });

    // Rich varied Indian architectural styles, footprints & heights across every city block
    const colors = [0xe8c9b0, 0xd8c39e, 0xc2cfd8, 0xe6b8a2, 0xc7d6c0, 0xd7dbe2, 0xd9a8a0, 0xc4b8cf, 0xf3e5ab, 0xb8d0eb];
    const isNightCity = this.mode === 'night';
    const blockCoords = [-92, -34, 34, 92];
    const sizeProfiles = [
      { w: 5.4, d: 5.0, h: 6.2 },
      { w: 7.8, d: 6.4, h: 12.8 },
      { w: 8.4, d: 7.2, h: 9.2 },
      { w: 6.6, d: 5.8, h: 7.0 },
      { w: 7.2, d: 6.0, h: 10.6 },
      { w: 5.8, d: 7.4, h: 14.2 },
    ];
    blockCoords.forEach((bx, bxi) => {
      blockCoords.forEach((bz, bzi) => {
        // Reserve SW inner block (-34, 34) for the Grand Hero City Park!
        if (bx === -34 && bz === 34) return;
        for (let k = 0; k < 2; k++) {
          const seed = bxi * 11 + bzi * 5 + k * 3;
          const ox = bx + (k === 0 ? -9.5 : 9.5);
          const oz = bz + (k === 0 ? -5.5 : 5.5) + (Math.random() - 0.5) * 3.5;
          const col = colors[seed % colors.length];
          const variant = (seed + bzi) % 5;
          const prof = sizeProfiles[(seed * 2 + bxi) % sizeProfiles.length];
          const w = prof.w + ((seed % 3) - 1) * 0.4;
          const d = prof.d + (((seed + 1) % 3) - 1) * 0.35;
          const h = prof.h + (Math.random() - 0.5) * 1.4;
          const house = createMohallaHouse(col, h, isNightCity, variant, w, d);
          house.position.set(ox, 0, oz);
          const faceAngles = [0, Math.PI, Math.PI / 2, -Math.PI / 2];
          const houseRot = faceAngles[(seed + (bx > 0 ? 1 : 0)) % 4];
          house.rotation.y = houseRot;
          this.scene.add(house);
          this.registerObstacle('house', ox, 0, oz, Math.max(w, d) * 0.54, 0, h + 2.4, undefined, {
            shape: 'box',
            halfW: w * 0.5,
            halfD: d * 0.5,
            rotY: houseRot,
          });
        }
      });
    });

    // Additional corner infill houses inside mohalla blocks for authentic dense Indian skyline
    [
      { bx: -92, bz: -92, ox: -9.5, oz: 10.5 }, { bx: -92, bz: -34, ox: -9.5, oz: 10.5 },
      { bx: -92, bz: 34, ox: -9.5, oz: -10.5 }, { bx: -92, bz: 92, ox: 9.5, oz: -10.5 },
      { bx: 92, bz: -92, ox: 9.5, oz: 10.5 }, { bx: 92, bz: -34, ox: 9.5, oz: -10.5 },
      { bx: 92, bz: 34, ox: 9.5, oz: 10.5 }, { bx: 92, bz: 92, ox: -9.5, oz: -10.5 },
      { bx: -34, bz: -92, ox: 9.5, oz: -10.5 }, { bx: 34, bz: -92, ox: -9.5, oz: -10.5 },
      { bx: -34, bz: 92, ox: 9.5, oz: 10.5 }, { bx: 34, bz: 92, ox: -9.5, oz: 10.5 },
    ].forEach((inf, ii) => {
      const hx = inf.bx + inf.ox;
      const hz = inf.bz + inf.oz;
      if (!isClearOfCityRoads(hx, hz, 2.2)) return;
      const prof = sizeProfiles[(ii * 3 + 1) % sizeProfiles.length];
      const h = prof.h * 0.88 + (ii % 3) * 1.6;
      const col = colors[(ii + 4) % colors.length];
      const house = createMohallaHouse(col, h, isNightCity, ii % 5, prof.w * 0.9, prof.d * 0.9);
      house.position.set(hx, 0, hz);
      const infRot = (ii % 4) * (Math.PI / 2);
      house.rotation.y = infRot;
      this.scene.add(house);
      this.registerObstacle('house', hx, 0, hz, Math.max(prof.w, prof.d) * 0.48, 0, h + 2.2, undefined, {
        shape: 'box',
        halfW: prof.w * 0.45,
        halfD: prof.d * 0.45,
        rotY: infRot,
      });
    });

    // Neighborhood Grand Sahar Mandir near SE inner courtyard plaza facing +Z avenue
    const isLitCity = this.mode === 'night' || this.mode === 'mela';
    const cityTemple = createCartoonTemple('sahar', isLitCity, true);
    cityTemple.position.set(34, 0, 48.5);
    cityTemple.rotation.y = 0;
    this.scene.add(cityTemple);
    this.registerObstacle('house', 34, 0, 48.5, 5.2, 0, 14, undefined, {
      shape: 'box',
      halfW: 5.2,
      halfD: 5.2,
      rotY: 0,
    });

    [{ x: -11, z: -15 }, { x: 54, z: -54 }, { x: -54, z: 54 }, { x: 11, z: 16 }, { x: -84, z: -38 }].forEach((spot) => {
      const tapri = createChaiTapri();
      tapri.position.set(spot.x, 0, spot.z);
      this.scene.add(tapri);
      this.registerObstacle('house', spot.x, 0, spot.z, 1.8, 0, 3.2);
    });

    const isLit = this.mode === 'night' || this.mode === 'mela';
    const addCityLamp = (x: number, z: number, rotY: number) => {
      const lamp = createStreetLamp(isLit);
      lamp.position.set(x, 0, z);
      lamp.rotation.y = rotY;
      this.scene.add(lamp);
      this.registerObstacle('pole', x, 0, z, 0.36, 0, 7.2);
      const bulb = lamp.getObjectByName('lampBulb') as THREE.Mesh | undefined;
      if (bulb && bulb.material instanceof THREE.MeshStandardMaterial) {
        this.streetLampBulbs.push(bulb.material);
      }
    };

    for (let pos = -90; pos <= 90; pos += 36) {
      [
        { x: -9, z: pos, rot: 0 },
        { x: 9, z: pos + 14, rot: Math.PI },
        { x: pos, z: -9, rot: -Math.PI / 2 },
        { x: pos + 14, z: 9, rot: Math.PI / 2 },
      ].forEach((lp) => {
        if (Math.hypot(lp.x, lp.z) < 26) return;
        addCityLamp(lp.x, lp.z, lp.rot);
      });
    }

    // Extra zebra crosswalks on outer avenue midpoints
    addZebraCrosswalk(-64, 0, false, 10);
    addZebraCrosswalk(64, 0, false, 10);
    addZebraCrosswalk(0, -64, true, 10);
    addZebraCrosswalk(0, 64, true, 10);

    [{ x: 14, z: 14 }, { x: 66, z: 52 }, { x: -56, z: -56 }].forEach((ts) => {
      const pole = createTransformerPole();
      pole.position.set(ts.x, 0, ts.z);
      this.scene.add(pole);
      this.transformerPositions.push(new THREE.Vector3(ts.x, 5.2, ts.z));
      this.registerObstacle('pole', ts.x, 0, ts.z, 0.65, 0, 6.8);
    });

    // Populate dense Indian street life, shops, bus stops, fountains, signals, furniture & ambient NPCs
    this.cityActivity = populateCityWorldDetails(
      this.scene,
      isLit,
      this.graphicsQuality,
      (x, z, r, maxY) => this.registerObstacle('house', x, 0, z, r, 0, maxY),
      addCityLamp
    );

    // Lush varied city avenue & park trees placed AFTER all houses, temples, tapris & street shops so ZERO trees clip into buildings!
    const cityRoadClear = (x: number, z: number) => isClearOfCityRoads(x, z, 2.4);
    const cityTreePalette: Array<FruitTreeKind | 'banyan'> = [
      'neem', 'ashoka', 'peepal', 'aam', 'amrood', 'nariyal',
      'kela', 'ashoka', 'neem', 'peepal', 'aam', 'banyan',
    ];
    [
      { x: -16, z: 42 }, { x: 16, z: -42 }, { x: -46, z: -16 },
      { x: 46, z: 16 }, { x: -82, z: 16 }, { x: 82, z: -16 },
      { x: -24, z: 48 }, { x: -44, z: 50 }, { x: 24, z: -48 },
      { x: 44, z: -50 }, { x: 25, z: 49 }, { x: 44, z: 49 },
      { x: -18, z: -48 }, { x: 18, z: 48 }, { x: -78, z: -48 }, { x: 78, z: 48 },
    ].forEach((tr, ti) => {
      // Skip avenue trees that overlap the Grand Hero City Park (which has its own curated palms & shade trees)
      if (tr.x > -53 && tr.x < -15 && tr.z > 18 && tr.z < 52) return;
      const kind = cityTreePalette[ti % cityTreePalette.length];
      const sc = kind === 'kela' ? 1.12 : kind === 'ashoka' ? 1.02 : kind === 'amrood' ? 1.06 : 0.96;
      const rad = kind === 'kela' || kind === 'ashoka' || kind === 'nariyal' ? 1.45 * sc : kind === 'banyan' || kind === 'peepal' ? 2.9 * sc : 2.35 * sc;
      const hMax = kind === 'nariyal' ? 12.6 * sc : kind === 'ashoka' ? 10.6 * sc : kind === 'banyan' || kind === 'peepal' || kind === 'neem' ? 8.8 * sc : 7.6 * sc;
      const spot = this.findClearTreeSpot(tr.x, tr.z, rad, cityRoadClear);
      if (!spot) return;
      const tree = kind === 'banyan' ? createCartoonBanyanTree(sc) : createFruitTree(kind, sc);
      tree.position.set(spot.x, 0, spot.z);
      tree.rotation.y = ti * 1.37 + spot.x * 0.13;
      this.scene.add(tree);
      this.registerObstacle('tree', spot.x, 0, spot.z, rad, 0, hMax);
      this.registerTreePhysics(tree, spot.x, spot.z, rad, hMax);
    });
  }

  private buildVillageGaon() {
    const isRainy = this.mode === 'rainy';

    this.landmarks = [
      { id: 'bazar', name: 'Gaon Haat Bazaar', hindiName: 'गाँव हाट बाज़ार', x: VILLAGE_BAZAAR.x, z: VILLAGE_BAZAAR.z, icon: '🛒', description: 'Kheton se aayi taaza fasal & mandi!' },
      { id: 'banyan', name: 'Bargad Chaupal', hindiName: 'बरगद चौपाल', x: -34, z: 24, icon: '🌳', description: 'Gaon ki baithak aur chhaon!' },
      { id: 'mandir', name: 'Gaon Mandir', hindiName: 'गाँव मंदिर', x: 54, z: -38, icon: '🛕', description: 'Shikhar mandir & ghanti' },
      { id: 'handpump', name: 'Desi Handpump', hindiName: 'हैंडपंप', x: -34, z: 54, icon: '🚰', description: 'Thanda paani & baatein' },
      { id: 'kuaan', name: 'Purana Kuaan', hindiName: 'कुआं', x: 32, z: -26, icon: '🧱', description: 'Pathar ka kuaan' },
      { id: 'bailgadi', name: 'Bail-Gadi Stop', hindiName: 'बैल-गाड़ी', x: 34, z: 46, icon: '🐂', description: 'Mandi jaane wali bail-gadi' },
      ...VILLAGE_CROP_FIELDS.map((cf) => ({
        id: cf.id,
        name: cf.name,
        hindiName: cf.hindiName,
        x: cf.x,
        z: cf.z,
        icon: cf.icon,
        description: cf.desc,
      })),
      ...VILLAGE_PLOWED_FIELDS.map((pf) => ({
        id: pf.id,
        name: pf.name,
        hindiName: pf.hindiName,
        x: pf.x,
        z: pf.z,
        icon: pf.plower === 'bullock' ? '🐂' : '🚜',
        description: pf.desc,
      })),
      { id: 'bagicha', name: 'Gaon Bagicha', hindiName: 'फलों का बगीचा', x: VILLAGE_BAGICHA.x, z: VILLAGE_BAGICHA.z, icon: '🥭', description: 'Kela, Aam, Litchi, Kathal & Jamun!' },
      { id: 'talab', name: 'Gaon Jheel', hindiName: 'गाँव झील / तालाब', x: VILLAGE_LAKE.x, z: VILLAGE_LAKE.z, icon: '🏞️', description: 'Pakka ghat, kamal aur machhliyan!' },
    ];

    // Rainy monsoon map: animated GLSL rainwater puddles & wet sheen with live planar reflections over grass!
    if (isRainy) {
      const fogCol = this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.color : new THREE.Color(0x4b5e6b);
      const fogDens = this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.density : 0.0022;
      const rainSheet = createAnimatedWaterMaterial(this.mode, this.sunOffsetVec, fogCol, fogDens, {
        opacity: 0.9,
        scale: 0.24,
        shallowColor: 0x1c4552,
        deepColor: 0x0b2530,
        isRainSheet: true,
        waveAmp: 0.0,
        reflectStrength: 0.96,
        sharedTime: this.sharedWaterTime,
        sharedSplashHits: this.sharedSplashHits,
      });
      this.waterHandles.push(rainSheet);
      const flowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(this.mapBound * 2.5, this.mapBound * 2.5, 1, 1),
        rainSheet.material
      );
      flowPlane.rotation.x = -Math.PI / 2;
      flowPlane.position.y = 0.055;
      flowPlane.renderOrder = 2;
      this.reflectionHiddenObjs.push(flowPlane);
      this.scene.add(flowPlane);
    }

    // Real 3D crossed wind-swaying grass & clover mats are now spawned by buildRealismFoliage() (replaces primitive cones!)

    // 5 Distinct Real 3D Crop Fields (Sarson, Gehu, Makka, Ganna, Dhan, Kela) with carved canal Naka inlets!
    VILLAGE_CROP_FIELDS.forEach((cf) => {
      const inlets = isRainy ? undefined : getCropFieldInlets(cf.id);
      const field = createCropField(cf.kind, cf.w, cf.d, isRainy, inlets);
      field.position.set(cf.x, isRainy ? 0.04 : 0.01, cf.z);
      this.scene.add(field);
    });

    // 2 Empty Plowed Fields (Khali Jutai Khet) with LIVE Bullock Wooden Hal & Tractor Cultivator!
    VILLAGE_PLOWED_FIELDS.forEach((pf) => {
      const plowed = createEmptyPlowedField(pf.w, pf.d, isRainy);
      plowed.position.set(pf.x, isRainy ? 0.05 : 0.015, pf.z);
      this.scene.add(plowed);

      const isBullock = pf.plower === 'bullock';
      const mesh = isBullock ? createBullockHalPlow() : createTractorWithHal();
      const rows = [-8.5, -5.2, -1.8, 1.8, 5.2, 8.5];
      const startRow = rows[0];
      mesh.position.set(pf.x - pf.w * 0.34, isRainy ? 0.14 : 0.09, pf.z + startRow);
      mesh.rotation.y = Math.PI / 2;
      this.scene.add(mesh);

      this.plowingUnits.push({
        mesh,
        cx: pf.x,
        cz: pf.z,
        halfLen: pf.w * 0.35,
        rows,
        rowIdx: 0,
        dir: 1,
        posAlong: -pf.w * 0.34,
        speed: isBullock ? 2.4 : 4.2,
        isBullock,
        dustAccum: 0,
      });
    });

    // Gaon Haat Bazaar (Center Market Hub where harvested crops & fruits are brought & sold!)
    const bazaar = createGaonBazaar(isRainy);
    bazaar.position.set(VILLAGE_BAZAAR.x, 0, VILLAGE_BAZAAR.z);
    this.scene.add(bazaar);
    this.registerObstacle('house', VILLAGE_BAZAAR.x, 0, VILLAGE_BAZAAR.z, 3.8, 0, 5.0);

    // Gaon Bagicha (Chappal Chaos 3D Orchard Sanctuary: Bamboo Gate, Gazebo, Wishing Well, Benches & Flowerbeds)
    const bx = VILLAGE_BAGICHA.x;
    const bz = VILLAGE_BAGICHA.z;
    const hw = VILLAGE_BAGICHA.w * 0.5;
    const hd = VILLAGE_BAGICHA.d * 0.5;

    const bagichaGarden = createGaonBagichaGarden(VILLAGE_BAGICHA.w, VILLAGE_BAGICHA.d, isRainy);
    bagichaGarden.position.set(bx, 0, bz);
    this.scene.add(bagichaGarden);

    // Structural colliders inside Bagicha (keep East gate gap dz in [-4.2..+4.2] & dirt footpath open!)
    this.registerObstacle('house', bx - 10.5, 0, bz, 4.1, 0, 5.8); // Hexagonal Terracotta Gazebo
    this.registerObstacle('house', bx + 4.5, 0, bz - 9.5, 2.05, 0, 3.3); // Ashlar Wishing Well
    [
      { x: bx + 9.2, z: bz + 6.4 },
      { x: bx + 9.8, z: bz - 6.4 },
      { x: bx - 1.6, z: bz + 6.2 },
    ].forEach((b) => this.registerObstacle('wall', b.x, 0, b.z, 1.35, 0, 1.2));

    // Bamboo gate wings (leaving central +X entrance wide open) & brick perimeter walls
    const gateWallX = bx + hw - 0.9;
    const halfGateGap = 4.2;
    const wingSpan = hd - 1.1 - halfGateGap;
    const wingCenterOffset = halfGateGap + wingSpan * 0.5;
    this.registerObstacle('wall', gateWallX, 0, bz - wingCenterOffset, 0.5, 0, 1.85, undefined, {
      shape: 'box',
      halfW: 0.45,
      halfD: wingSpan * 0.5,
    });
    this.registerObstacle('wall', gateWallX, 0, bz + wingCenterOffset, 0.55, 0, 2.1, undefined, {
      shape: 'box',
      halfW: 0.55,
      halfD: wingSpan * 0.5,
    });
    this.registerObstacle('wall', bx - hw + 0.5, 0, bz, 0.45, 0, 1.55, undefined, {
      shape: 'box',
      halfW: 0.45,
      halfD: hd - 0.7,
    });
    this.registerObstacle('wall', bx, 0, bz - hd + 0.5, 0.45, 0, 1.55, undefined, {
      shape: 'box',
      halfW: hw - 0.7,
      halfD: 0.45,
    });
    this.registerObstacle('wall', bx, 0, bz + hd - 0.5, 0.45, 0, 1.55, undefined, {
      shape: 'box',
      halfW: hw - 0.7,
      halfD: 0.45,
    });

    // Framing Orchard Trees (all 8 species & varied heights kept clear of central path, gazebo & wishing well)
    const orchardTrees: Array<{ kind: FruitTreeKind; x: number; z: number; s: number; hy: number; r: number }> = [
      // Entrance framing: Mango (Aam) with hanging mangoes + foreground Banana (Kela) clump
      { kind: 'aam', x: bx + 17.0, z: bz + 10.5, s: 1.08, hy: 1.05, r: 8.5 },
      { kind: 'kela', x: bx + 20.5, z: bz + 15.5, s: 0.96, hy: 1.0, r: 4.2 },
      { kind: 'aam', x: bx + 16.5, z: bz - 10.5, s: 1.06, hy: 1.05, r: 8.4 },
      { kind: 'kela', x: bx + 19.5, z: bz - 16.5, s: 0.82, hy: 0.92, r: 3.6 },
      // Left side (+Z) varied orchard canopy
      { kind: 'papita', x: bx + 6.5, z: bz + 12.5, s: 0.92, hy: 1.02, r: 4.8 },
      { kind: 'amrood', x: bx - 1.5, z: bz + 13.5, s: 1.02, hy: 1.0, r: 5.2 },
      { kind: 'litchi', x: bx + 12.0, z: bz + 17.5, s: 0.88, hy: 0.92, r: 5.0 },
      { kind: 'kathal', x: bx - 11.5, z: bz + 13.5, s: 1.12, hy: 1.12, r: 10.2 },
      { kind: 'jamun', x: bx - 20.5, z: bz + 15.5, s: 1.15, hy: 1.15, r: 11.2 },
      { kind: 'nariyal', x: bx - 19.5, z: bz + 8.0, s: 1.08, hy: 1.12, r: 13.8 },
      // Right side (-Z) framing behind & beside the Wishing Well
      { kind: 'papita', x: bx + 11.5, z: bz - 16.5, s: 0.88, hy: 0.98, r: 4.6 },
      { kind: 'amrood', x: bx - 1.5, z: bz - 15.5, s: 0.96, hy: 0.94, r: 4.8 },
      { kind: 'litchi', x: bx - 10.5, z: bz - 14.5, s: 1.06, hy: 1.08, r: 5.8 },
      { kind: 'aam', x: bx - 18.5, z: bz - 13.5, s: 1.18, hy: 1.08, r: 9.2 },
      { kind: 'nariyal', x: bx + 0.5, z: bz - 18.8, s: 1.0, hy: 1.06, r: 12.6 },
      // Back backdrop behind Gazebo (-X edge)
      { kind: 'jamun', x: bx - 21.0, z: bz - 2.0, s: 1.22, hy: 1.18, r: 11.6 },
      { kind: 'kathal', x: bx - 19.0, z: bz + 3.8, s: 0.94, hy: 0.96, r: 8.6 },
      { kind: 'litchi', x: bx - 19.5, z: bz - 7.5, s: 0.82, hy: 0.9, r: 4.6 },
      { kind: 'nariyal', x: bx - 21.8, z: bz - 17.5, s: 1.24, hy: 1.18, r: 14.8 },
      { kind: 'nariyal', x: bx + 19.5, z: bz + 18.2, s: 1.04, hy: 1.08, r: 12.6 },
    ];
    orchardTrees.forEach((ot, oi) => {
      const colRad = ot.kind === 'kela' || ot.kind === 'papita' || ot.kind === 'nariyal' ? 1.35 * ot.s : 2.6 * ot.s;
      const safe = this.isSpotClearForTree(ot.x, ot.z, colRad, undefined, 0.9)
        ? { x: ot.x, z: ot.z }
        : this.findClearTreeSpot(ot.x, ot.z, colRad, undefined, 0.9) ?? { x: ot.x, z: ot.z };
      const tMesh = createFruitTree(ot.kind, ot.s);
      tMesh.position.set(safe.x, isRainy ? 0.13 : 0.05, safe.z);
      tMesh.scale.set(ot.s, ot.s * ot.hy, ot.s);
      tMesh.rotation.y = oi * 1.37 + safe.x * 0.21;
      this.scene.add(tMesh);
      this.registerObstacle('tree', safe.x, 0, safe.z, colRad, 0, ot.r);
      this.registerTreePhysics(tMesh, safe.x, safe.z, colRad, ot.r);
    });

    // Village Lake / Pakka Talab (water bank blocks ground NPCs & vehicles, flying player glides right over!)
    const lake = createVillageLake(isRainy);
    lake.position.set(VILLAGE_LAKE.x, 0, VILLAGE_LAKE.z);
    this.scene.add(lake);
    this.villageLakeMesh = lake;
    this.registerObstacle('water', VILLAGE_LAKE.x, 0, VILLAGE_LAKE.z, Math.min(VILLAGE_LAKE.rx, VILLAGE_LAKE.rz) * 0.85, -1, 1.5, undefined, {
      shape: 'box',
      halfW: VILLAGE_LAKE.rx * 0.82,
      halfD: VILLAGE_LAKE.rz * 0.8,
      layer: LAYER_WATER_EDGE,
    });

    // Authentic Indian Village Khanja Roads (Dusty Kachhi Mitti + Weathered 45° Herringbone Brick Lane + Sunken Muddy Ditch + Grassy Verge)
    const dirtPBR = getDirtPBR();
    const khanjaMainPBR = getKhanjaRoadPBR();
    const khanjaSpurPBR = getKhanjaSpurPBR();
    const roadY = isRainy ? 0.168 : 0.082;
    const shoulderY = isRainy ? 0.128 : 0.036;

    const mainRoadMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x8f8274 : 0xffffff,
      map: khanjaMainPBR.map,
      normalMap: khanjaMainPBR.normalMap,
      normalScale: new THREE.Vector2(isRainy ? 1.75 : 2.15, isRainy ? 1.75 : 2.15),
      roughnessMap: khanjaMainPBR.roughnessMap,
      roughness: isRainy ? 0.34 : 0.96,
      metalness: isRainy ? 0.14 : 0.02,
      envMapIntensity: isRainy ? 0.92 : 0.42,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const spurRoadMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x877a6b : 0xf7f2ea,
      map: khanjaSpurPBR.map,
      normalMap: khanjaSpurPBR.normalMap,
      normalScale: new THREE.Vector2(isRainy ? 1.45 : 1.75, isRainy ? 1.45 : 1.75),
      roughnessMap: khanjaSpurPBR.roughnessMap,
      roughness: isRainy ? 0.4 : 0.95,
      metalness: isRainy ? 0.1 : 0.01,
      envMapIntensity: isRainy ? 0.78 : 0.38,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x5c4a35 : 0x9e8c6e,
      map: dirtPBR.map,
      roughnessMap: dirtPBR.roughnessMap,
      roughness: isRainy ? 0.74 : 0.95,
      metalness: 0.0,
    });

    // Cross-section profile matching real village road photo:
    // grassy left edge -> dusty compacted earth crown -> proud herringbone brick spine -> grass lip -> sunken muddy ditch -> grassy bank
    const MAIN_PROFILE: Array<[number, number, number]> = [
      [-1.08, -0.044, 0.0],   // Left grassy meadow feather
      [-0.76,  0.004, 0.14],  // Dusty compacted soil track edge
      [-0.12,  0.028, 0.43],  // Dust/brick transition crown
      [ 0.46,  0.036, 0.73],  // Proud weathered herringbone brick spine
      [ 0.66,  0.006, 0.81],  // Narrow grassy brick border
      [ 0.82, -0.042, 0.875], // Physically sunken muddy drainage ditch (kachhi naali)
      [ 1.08,  0.008, 1.0],   // Outer grassy verge bank (khet ki med)
    ];

    const addKachhiRoad = (
      points: Array<{ x: number; z: number }>,
      width: number,
      yOff: number,
      smoothSubdiv: boolean = false,
      isMainKhanja: boolean = false
    ) => {
      let sampledPts = points;
      if (smoothSubdiv && points.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(
          points.map((pt) => new THREE.Vector3(pt.x, 0, pt.z)),
          false,
          'centripetal',
          0.5
        );
        const segs = Math.max(10, Math.round(curve.getLength() / 2.2));
        sampledPts = curve.getPoints(segs).map((v) => ({ x: v.x, z: v.z }));
      }

      const count = sampledPts.length;
      if (count < 2) return;

      if (isMainKhanja) {
        const pLen = MAIN_PROFILE.length;
        const positions: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];
        let distAcc = 0;

        for (let i = 0; i < count; i++) {
          const p = sampledPts[i];
          const prev = sampledPts[Math.max(0, i - 1)];
          const next = sampledPts[Math.min(count - 1, i + 1)];
          if (i > 0) distAcc += Math.hypot(p.x - prev.x, p.z - prev.z);

          let tx = next.x - prev.x;
          let tz = next.z - prev.z;
          const len = Math.hypot(tx, tz) || 1;
          tx /= len;
          tz /= len;
          const nx = -tz;
          const nz = tx;
          const hw = width * 0.56;
          // Physical brick scale: ~6.2m per repeat keeps herringbone bricks realistic along curves
          const vCoord = distAcc / 6.2;

          for (let j = 0; j < pLen; j++) {
            const [lat, dy, uCoord] = MAIN_PROFILE[j];
            positions.push(p.x + nx * (lat * hw), yOff + dy, p.z + nz * (lat * hw));
            uvs.push(uCoord, vCoord);
          }

          if (i < count - 1) {
            const rowA = i * pLen;
            const rowB = (i + 1) * pLen;
            for (let j = 0; j < pLen - 1; j++) {
              indices.push(rowA + j, rowA + j + 1, rowB + j, rowA + j + 1, rowB + j + 1, rowB + j);
            }
          }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, mainRoadMat);
        mesh.receiveShadow = true;
        mesh.renderOrder = 1;
        this.scene.add(mesh);
        return;
      }

      // Narrower rural connecting spurs with scattered khanja brick center and grassy feathered verges
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      let distAcc = 0;
      for (let i = 0; i < count; i++) {
        const p = sampledPts[i];
        const prev = sampledPts[Math.max(0, i - 1)];
        const next = sampledPts[Math.min(count - 1, i + 1)];
        if (i > 0) distAcc += Math.hypot(p.x - prev.x, p.z - prev.z);

        let tx = next.x - prev.x;
        let tz = next.z - prev.z;
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        const nx = -tz;
        const nz = tx;
        const hw = width * 0.56;
        const vCoord = distAcc / 4.2;

        positions.push(p.x - nx * hw, shoulderY + 0.004, p.z - nz * hw);
        positions.push(p.x, yOff + 0.012, p.z);
        positions.push(p.x + nx * hw, shoulderY + 0.004, p.z + nz * hw);
        uvs.push(0, vCoord, 0.5, vCoord, 1, vCoord);

        if (i < count - 1) {
          const base = i * 3;
          indices.push(base, base + 1, base + 3, base + 1, base + 4, base + 3);
          indices.push(base + 1, base + 2, base + 4, base + 2, base + 5, base + 4);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, spurRoadMat);
      mesh.receiveShadow = true;
      mesh.renderOrder = 1;
      this.scene.add(mesh);
    };

    const villageRoads = getVillageRoadPolylines();
    villageRoads.forEach((vr, idx) => {
      addKachhiRoad(vr.points, vr.width, roadY + idx * 0.0014, true, true);
    });

    // Smooth Khanja-and-dust connecting spurs for EVERY house, mandir, field, bagicha & lake ghat
    const connectSpur = (sx: number, sz: number, w = 3.8, startDirX = 0, startDirZ = 0) => {
      const target = findNearestPointOnVillageRoad(sx, sz);
      const dx = target.x - sx;
      const dz = target.z - sz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.8) return;
      const ux = dx / dist;
      const uz = dz / dist;
      const endPt = { x: target.x + ux * 1.4, z: target.z + uz * 1.4 };
      const pts: Array<{ x: number; z: number }> = [{ x: sx, z: sz }];
      if (dist > 6.5) {
        const pushOut = Math.min(4.2, dist * 0.28);
        if (Math.hypot(startDirX, startDirZ) > 0.1) {
          pts.push({ x: sx + startDirX * pushOut, z: sz + startDirZ * pushOut });
        }
        const curveSign = (sx * 0.37 + sz * 0.23) >= 0 ? 1 : -1;
        const perpX = -uz * Math.min(2.2, dist * 0.11) * curveSign;
        const perpZ = ux * Math.min(2.2, dist * 0.11) * curveSign;
        pts.push({
          x: (sx + target.x) * 0.5 + perpX,
          z: (sz + target.z) * 0.5 + perpZ,
        });
      }
      pts.push(endPt);
      addKachhiRoad(pts, w, roadY - 0.012, true, false);
    };
    // Connect every crop & plowed field ONLY up to its OUTSIDE fence/bund edge — NEVER inside the crops!
    const connectOutsideFieldEdge = (cx: number, cz: number, w: number, d: number, roadW = 4.2) => {
      const hw = w * 0.5 + 2.2;
      const hd = d * 0.5 + 2.2;
      const candidates = [
        { x: cx, z: cz - hd, dx: 0, dz: -1 },
        { x: cx, z: cz + hd, dx: 0, dz: 1 },
        { x: cx - hw, z: cz, dx: -1, dz: 0 },
        { x: cx + hw, z: cz, dx: 1, dz: 0 },
      ];
      let best = candidates[0];
      let bestDist = Infinity;
      for (const c of candidates) {
        const rd = distanceToNearestVillageRoad(c.x, c.z);
        if (rd < bestDist) {
          bestDist = rd;
          best = c;
        }
      }
      if (bestDist < 1.8) return; // Main road already runs right alongside the field edge!
      connectSpur(best.x, best.z, roadW, best.dx, best.dz);
    };
    VILLAGE_CROP_FIELDS.forEach((cf) => connectOutsideFieldEdge(cf.x, cf.z, cf.w, cf.d, 4.0));
    VILLAGE_PLOWED_FIELDS.forEach((pf) => connectOutsideFieldEdge(pf.x, pf.z, pf.w, pf.d, 4.0));
    connectSpur(VILLAGE_BAGICHA.x + VILLAGE_BAGICHA.w * 0.5 + 2.8, VILLAGE_BAGICHA.z, 4.4, 1, 0);
    connectSpur(VILLAGE_LAKE.x - (VILLAGE_LAKE.rx + 2.6), VILLAGE_LAKE.z, 4.6, -1, 0);
    connectSpur(VILLAGE_BAZAAR.x, VILLAGE_BAZAAR.z + 15, 6.2, 0, 1);

    // Authentic Roadside Rural Environment along Gaon Khanja Roads (InstancedMesh — fast & zero road blocking!)
    // Matches the user's road photo: grassy ditch verges, broadleaf weeds, red-flowering hibiscus bushes, dry straw/twig piles & stray broken bricks
    const isClearVerge = (vx: number, vz: number, minRoadGap: number): boolean => {
      if (Math.abs(vx) > this.mapBound - 6 || Math.abs(vz) > this.mapBound - 6) return false;
      const dR = distanceToNearestVillageRoad(vx, vz);
      if (dR < minRoadGap || dR > 4.2) return false;
      if (!isRainy && isNearIrrigationCanal(vx, vz, 2.3)) return false;
      if (Math.hypot((vx - VILLAGE_LAKE.x) / (VILLAGE_LAKE.rx + 4), (vz - VILLAGE_LAKE.z) / (VILLAGE_LAKE.rz + 4)) < 1.0) return false;
      if (Math.abs(vx - VILLAGE_BAZAAR.x) < VILLAGE_BAZAAR.w * 0.58 && Math.abs(vz - VILLAGE_BAZAAR.z) < VILLAGE_BAZAAR.d * 0.62) return false;
      if (Math.abs(vx - 54) < 8.5 && Math.abs(vz - (-38)) < 8.5) return false; // Mandir apron
      if (Math.hypot(vx - (-34), vz - 24) < 10.5) return false; // Bargad Chaupal
      for (const h of VILLAGE_HUTS) {
        if (Math.hypot(vx - h.x, vz - h.z) < 6.4) return false;
      }
      for (const cf of VILLAGE_CROP_FIELDS) {
        if (Math.abs(vx - cf.x) < cf.w * 0.52 && Math.abs(vz - cf.z) < cf.d * 0.52) return false;
      }
      for (const pf of VILLAGE_PLOWED_FIELDS) {
        if (Math.abs(vx - pf.x) < pf.w * 0.52 && Math.abs(vz - pf.z) < pf.d * 0.52) return false;
      }
      return true;
    };

    const vergeMult = this.graphicsQuality === 'high' ? 1.0 : this.graphicsQuality === 'medium' ? 0.65 : 0.35;
    const vergeWeedMax = Math.round(520 * vergeMult);
    const shrubMax = Math.round(58 * vergeMult);
    const blossomMax = shrubMax * 9;
    const twigMax = Math.round(280 * vergeMult);
    const rubbleMax = Math.round(90 * vergeMult);

    const weedGeo = new THREE.ConeGeometry(0.16, 0.38, 4);
    weedGeo.translate(0, 0.19, 0);
    const weedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: isRainy ? 0.62 : 0.88,
      metalness: 0.0,
    });
    const shrubLeafGeo = new THREE.DodecahedronGeometry(0.56, 1);
    shrubLeafGeo.scale(1.22, 0.72, 1.15);
    const shrubMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x265c29 : 0x3f7531,
      roughness: isRainy ? 0.56 : 0.85,
      metalness: 0.0,
    });
    const blossomGeo = new THREE.SphereGeometry(0.085, 6, 5);
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48, // Vivid crimson Hibiscus (gudhal) blossoms like photo bottom-left
      emissive: 0x5c0a1e,
      emissiveIntensity: 0.18,
      roughness: 0.58,
    });
    const twigGeo = new THREE.CylinderGeometry(0.018, 0.025, 0.68, 4);
    twigGeo.rotateZ(Math.PI / 2);
    const twigMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x614930 : 0xa6895a,
      roughness: isRainy ? 0.74 : 0.94,
    });
    const brickGeo = new THREE.BoxGeometry(0.24, 0.085, 0.13);
    const brickMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x7c6152 : 0xb8967c,
      roughness: isRainy ? 0.55 : 0.92,
    });

    const weedInst = new THREE.InstancedMesh(weedGeo, weedMat, vergeWeedMax);
    const shrubInst = new THREE.InstancedMesh(shrubLeafGeo, shrubMat, shrubMax);
    const blossomInst = new THREE.InstancedMesh(blossomGeo, blossomMat, blossomMax);
    const twigInst = new THREE.InstancedMesh(twigGeo, twigMat, twigMax);
    const brickInst = new THREE.InstancedMesh(brickGeo, brickMat, rubbleMax);

    let wCount = 0;
    let sCount = 0;
    let blCount = 0;
    let twCount = 0;
    let brCount = 0;
    const vd = new THREE.Object3D();
    const vc = new THREE.Color();
    const vHash = (a: number, b: number) => {
      const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
      return s - Math.floor(s);
    };

    const baseGroundY = isRainy ? 0.11 : 0.02;
    for (let rIdx = 0; rIdx < villageRoads.length; rIdx++) {
      const vr = villageRoads[rIdx];
      const pts = vr.points;
      const hw = vr.width * 0.56;
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const prev = pts[i - 1];
        const next = pts[i + 1];
        let tx = next.x - prev.x;
        let tz = next.z - prev.z;
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        const nx = -tz;
        const nz = tx;

        // Place weeds & sparse ditch grass hugging both sides of the road
        for (const side of [-1, 1]) {
          for (let k = 0; k < 2 && wCount < vergeWeedMax; k++) {
            const h1 = vHash(rIdx * 31 + i, k * 7 + side * 13);
            const h2 = vHash(rIdx * 17 + i * 3, k * 11 + side * 5);
            const along = (h1 - 0.5) * 4.2;
            const lat = hw + 0.35 + h2 * 2.1;
            const wx = p.x + tx * along + nx * side * lat;
            const wz = p.z + tz * along + nz * side * lat;
            if (!isClearVerge(wx, wz, 0.32)) continue;
            const sc = 0.72 + h1 * 0.85;
            vd.position.set(wx, baseGroundY, wz);
            vd.rotation.set((h2 - 0.5) * 0.25, h1 * Math.PI * 2, (h1 - 0.5) * 0.25);
            vd.scale.set(sc * (0.9 + h2 * 0.45), sc * (0.65 + h2 * 0.85), sc);
            vd.updateMatrix();
            weedInst.setMatrixAt(wCount, vd.matrix);
            vc.setHex(
              isRainy
                ? h1 > 0.4 ? 0x1c6b31 : 0x2c6e2f
                : h1 > 0.74 ? 0x9ca14a : h2 > 0.45 ? 0x5f8f34 : 0x457028
            );
            weedInst.setColorAt(wCount, vc);
            wCount++;
          }
        }

        // Occasional Red-Flowering Hibiscus (gudhal) Roadside Bushes tucked beside dusty shoulder
        if (sCount < shrubMax && i % 3 === 0) {
          const sh = vHash(rIdx * 43 + i, 91.2);
          if (sh > 0.34) {
            const side = sh > 0.67 ? -1 : 1;
            const lat = hw + 1.05 + (sh % 0.3) * 2.6;
            const sx = p.x + nx * side * lat;
            const sz = p.z + nz * side * lat;
            if (isClearVerge(sx, sz, 0.85)) {
              const sScale = 0.88 + (vHash(i, rIdx + 5) * 0.55);
              vd.position.set(sx, baseGroundY + 0.26 * sScale, sz);
              vd.rotation.set(0, sh * Math.PI * 2, 0);
              vd.scale.setScalar(sScale);
              vd.updateMatrix();
              shrubInst.setMatrixAt(sCount, vd.matrix);
              sCount++;

              // Cluster bright crimson hibiscus blossoms over shrub foliage
              for (let f = 0; f < 9 && blCount < blossomMax; f++) {
                const fa = (f / 9) * Math.PI * 2 + sh * 3.1;
                const fr = (0.3 + (f % 3) * 0.14) * sScale;
                const fy = baseGroundY + (0.42 + (f % 2) * 0.16) * sScale;
                vd.position.set(sx + Math.cos(fa) * fr, fy, sz + Math.sin(fa) * fr);
                vd.rotation.set(0, fa, 0);
                vd.scale.setScalar(0.85 + (f % 3) * 0.22);
                vd.updateMatrix();
                blossomInst.setMatrixAt(blCount, vd.matrix);
                blCount++;
              }
            }
          }
        }

        // Dry Golden Straw / Twig Piles (puwal / brushwood) right alongside the ditch & dusty shoulder
        if (twCount + 5 < twigMax && i % 4 === 1) {
          const th = vHash(rIdx * 59 + i, 27.4);
          if (th > 0.42) {
            const side = th > 0.7 ? 1 : -1;
            const lat = hw + 0.55 + (th % 0.25) * 2.8;
            const bx = p.x + nx * side * lat;
            const bz = p.z + nz * side * lat;
            if (isClearVerge(bx, bz, 0.45)) {
              for (let t = 0; t < 5; t++) {
                const t1 = vHash(i * 11 + t, rIdx * 23);
                const t2 = vHash(i * 7 + t, rIdx * 19 + 4);
                vd.position.set(bx + (t1 - 0.5) * 0.55, baseGroundY + 0.04 + (t % 2) * 0.025, bz + (t2 - 0.5) * 0.55);
                vd.rotation.set((t1 - 0.5) * 0.22, t2 * Math.PI, (t2 - 0.5) * 0.2);
                vd.scale.set(0.65 + t1 * 0.85, 0.8, 0.8);
                vd.updateMatrix();
                twigInst.setMatrixAt(twCount, vd.matrix);
                twCount++;
              }
            }
          }
        }

        // Stray Weathered Broken Bricks & Field Stones along the muddy ditch edge
        if (brCount < rubbleMax && i % 3 === 2) {
          const bh = vHash(rIdx * 71 + i, 53.8);
          if (bh > 0.45) {
            const lat = hw + 0.25 + (bh - 0.45) * 2.1;
            const rx = p.x + nx * lat; // Primarily outer ditch bank (+nx side matches ditch profile)
            const rz = p.z + nz * lat;
            if (isClearVerge(rx, rz, 0.25)) {
              vd.position.set(rx, baseGroundY + 0.032, rz);
              vd.rotation.set((bh - 0.5) * 0.14, bh * Math.PI * 2, (bh - 0.6) * 0.1);
              vd.scale.set(0.85 + bh * 0.5, 0.9, 0.85 + (1 - bh) * 0.4);
              vd.updateMatrix();
              brickInst.setMatrixAt(brCount, vd.matrix);
              brCount++;
            }
          }
        }
      }
    }

    const finalizeVergeInst = (inst: THREE.InstancedMesh, cnt: number, castSh: boolean) => {
      if (cnt <= 0) return;
      inst.count = cnt;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = castSh;
      inst.receiveShadow = true;
      this.scene.add(inst);
    };
    const vergeCast = !this.isSoftwareGl && this.graphicsQuality === 'high';
    finalizeVergeInst(weedInst, wCount, false);
    finalizeVergeInst(shrubInst, sCount, vergeCast);
    finalizeVergeInst(blossomInst, blCount, false);
    finalizeVergeInst(twigInst, twCount, false);
    finalizeVergeInst(brickInst, brCount, false);

    // Bargad Chaupal shade tree beside South-West Bazaar
    const chabutara = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 0.36, 24), shoulderMat);
    chabutara.position.set(-34, 0.18, 24);
    chabutara.receiveShadow = true;
    this.scene.add(chabutara);
    const banyan = createCartoonBanyanTree(1.35);
    banyan.position.set(-34, 0.32, 24);
    this.scene.add(banyan);
    this.registerObstacle('tree', -34, 0, 24, 4.0, 0, 14);
    this.registerTreePhysics(banyan, -34, 24, 4.0, 14);

    // Road Potholes (Gadhe) directly along the winding Kachhi Sadak splines in Rainy map!
    if (isRainy) {
      villageRoads.forEach((vr, rIdx) => {
        for (let pi = 4; pi < vr.points.length - 3; pi += 9) {
          const p = vr.points[pi];
          const nx = ((pi + rIdx) % 2 === 0 ? 1 : -1) * 1.4;
          const ph = { x: p.x + nx, z: p.z - nx * 0.6, r: 1.5 + ((pi + rIdx) % 3) * 0.18 };
          const hole = createRoadPothole(ph.r);
          hole.position.set(ph.x, roadY + 0.015, ph.z);
          this.scene.add(hole);
          this.potholeSpots.push(ph);
        }
      });
    }

    const plinthMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x6b533b : 0x8d6e4c,
      roughness: 0.94,
    });

    const mandirApron = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.08, 13.2), plinthMat);
    mandirApron.position.set(54, isRainy ? 0.08 : 0.04, -38);
    mandirApron.receiveShadow = true;
    this.scene.add(mandirApron);
    const mandir = createCartoonTemple('gawn', isRainy, true);
    mandir.position.set(54, isRainy ? 0.12 : 0.04, -38);
    mandir.rotation.y = -Math.PI / 2;
    this.scene.add(mandir);
    this.registerObstacle('house', 54, 0, -38, 4.9, 0, 13, undefined, {
      shape: 'box',
      halfW: 4.8,
      halfD: 4.8,
      rotY: -Math.PI / 2,
    });
    // Connect Mandir front entrance steps (-X direction after -PI/2 rotation) cleanly to the nearest village road
    connectSpur(48.6, -38, 4.8, -1, 0);

    const hp = createDesiHandpump();
    hp.position.set(-34, isRainy ? 0.14 : 0, 54);
    this.scene.add(hp);
    this.registerObstacle('pole', -34, 0, 54, 0.72, 0, 2.2);
    const well = createCartoonWell();
    well.position.set(32, isRainy ? 0.14 : 0, -26);
    this.scene.add(well);
    this.registerObstacle('house', 32, 0, -26, 2.2, 0, 4.2);
    const cart = createCartoonBullockCart();
    cart.position.set(34, isRainy ? 0.14 : 0, 46);
    cart.rotation.y = -0.3;
    this.scene.add(cart);
    this.registerObstacle('stall', 34, 0, 46, 2.4, 0, 2.8, undefined, {
      shape: 'box',
      halfW: 1.5,
      halfD: 2.3,
      rotY: -0.3,
    });

    // 26 Roadside Village Huts — every doorway faces the road directly with a sandy courtyard apron (duaar/aangan) & wide khanja lane!
    const courtyardMat = new THREE.MeshStandardMaterial({
      color: isRainy ? 0x736350 : 0xcbbba0,
      map: dirtPBR.map,
      normalMap: dirtPBR.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: dirtPBR.roughnessMap,
      roughness: isRainy ? 0.56 : 0.94,
      metalness: 0.0,
      envMapIntensity: isRainy ? 0.5 : 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const courtyardGeo = new THREE.CircleGeometry(1, 16);
    courtyardGeo.rotateX(-Math.PI / 2);

    VILLAGE_HUTS.forEach((h) => {
      const fdx = Math.sin(h.r);
      const fdz = Math.cos(h.r);
      // Warm compacted earthen duaar/aangan courtyard connecting hut doorway + charpai area to the road spur
      const apron = new THREE.Mesh(courtyardGeo, courtyardMat);
      apron.scale.set(4.5 * h.s, 1, 4.9 * h.s);
      apron.position.set(h.x + fdx * 3.1 * h.s, roadY - 0.018, h.z + fdz * 3.1 * h.s);
      apron.rotation.y = h.r;
      apron.receiveShadow = true;
      apron.renderOrder = 1;
      this.scene.add(apron);

      // Wide crisp khanja-and-earth driveway running seamlessly from front doorstep into the main village road!
      connectSpur(h.x + fdx * 1.9 * h.s, h.z + fdz * 1.9 * h.s, 4.6, fdx, fdz);
      if (isRainy) {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(7.2 * h.s, 0.24, 7.2 * h.s), plinthMat);
        pad.position.set(h.x, 0.12, h.z);
        pad.rotation.y = h.r;
        pad.receiveShadow = true;
        this.scene.add(pad);
      }
      const hut = createVillageHut(h.c, h.v, h.s);
      hut.position.set(h.x, isRainy ? 0.22 : 0, h.z);
      hut.rotation.y = h.r;
      this.scene.add(hut);
      this.registerObstacle('house', h.x, 0, h.z, 3.2 * h.s, 0, 6.4 * h.s, undefined, {
        shape: 'box',
        halfW: 2.75 * h.s,
        halfD: 2.55 * h.s,
        rotY: h.r,
      });
    });

    // Outer countryside shade trees
    [
      [-156, -152],
      [156, -154],
      [158, 152],
      [-152, 154],
      [-86, 168],
      [84, 166],
      [168, 12],
      [-168, -14],
      [-24, -158],
      [26, -158],
    ].forEach(([tx, tz], i) => {
      const outerKinds: Array<FruitTreeKind | 'banyan'> = [
        'peepal', 'nariyal', 'aam', 'neem', 'banyan', 'ashoka', 'kela', 'amrood', 'peepal', 'neem',
      ];
      const kind = outerKinds[i % outerKinds.length];
      const sc = 0.78 + (i % 4) * 0.15;
      const hy = 0.9 + (i % 3) * 0.12;
      const tRad = kind === 'nariyal' || kind === 'ashoka' || kind === 'kela' ? 1.45 * sc : 2.8 * sc;
      const spot = this.findClearTreeSpot(tx, tz, tRad, (x, z) =>
        distanceToNearestVillageRoad(x, z) > 4.0 && (isRainy || !isNearIrrigationCanal(x, z, 2.8))
      );
      if (!spot) return;
      const tree = kind === 'banyan' ? createCartoonBanyanTree(sc) : createFruitTree(kind, sc);
      tree.position.set(spot.x, isRainy ? 0.08 : 0, spot.z);
      tree.scale.set(sc, sc * hy, sc);
      tree.rotation.y = i * 1.45;
      this.scene.add(tree);
      const tH = 10.2 * sc * hy;
      this.registerObstacle('tree', spot.x, 0, spot.z, tRad, 0, tH);
      this.registerTreePhysics(tree, spot.x, spot.z, tRad, tH);
    });

    // 12 Live Harvest-to-Bazaar Villagers walking crops & fruits along the winding roads into Gaon Bazaar!
    const produceKinds: Array<'sarson' | 'gehu' | 'makka' | 'ganna' | 'dhan' | 'bagicha'> = [
      'sarson', 'gehu', 'makka', 'ganna', 'dhan', 'bagicha',
    ];
    for (let wi = 0; wi < 12; wi++) {
      const kind = produceKinds[wi % produceKinds.length];
      const route = getHarvestToBazaarRoute(kind);
      const startAtBazaar = wi >= 6;
      const startIdx = startAtBazaar
        ? Math.max(0, route.length - 1 - ((wi * 3) % Math.max(1, route.length - 2)))
        : (wi * 3) % Math.max(1, route.length - 1);
      const sp = route[startIdx];
      const wMesh = createHarvestWorker(kind, wi);
      const baseWy = isRainy ? 0.15 : 0.06;
      wMesh.position.set(sp.x, baseWy, sp.z);
      this.scene.add(wMesh);

      const carryLoad = wMesh.getObjectByName('carryLoad') || null;
      if (carryLoad) carryLoad.visible = !startAtBazaar;

      this.harvestWorkers.push({
        mesh: wMesh,
        carryLoad,
        leftLeg: wMesh.getObjectByName('leftLeg') || null,
        rightLeg: wMesh.getObjectByName('rightLeg') || null,
        route,
        idx: startIdx,
        state: startAtBazaar ? 'toField' : 'toBazaar',
        timer: 0,
        speed: 4.2 + (wi % 3) * 0.55,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Fishermen actively casting & reeling fish in Pakka Talab Lake & flowing monsoon streams
    const faceLake = (fx: number, fz: number) =>
      Math.atan2(VILLAGE_LAKE.x - fx, VILLAGE_LAKE.z - fz);
    const fishermanSpots = isRainy
      ? [
          { x: VILLAGE_LAKE.x - 19, z: VILLAGE_LAKE.z, rot: faceLake(VILLAGE_LAKE.x - 19, VILLAGE_LAKE.z) },
          { x: VILLAGE_LAKE.x, z: VILLAGE_LAKE.z - 15, rot: faceLake(VILLAGE_LAKE.x, VILLAGE_LAKE.z - 15) },
          { x: VILLAGE_LAKE.x + 18, z: VILLAGE_LAKE.z + 6, rot: faceLake(VILLAGE_LAKE.x + 18, VILLAGE_LAKE.z + 6) },
          { x: 42, z: 118, rot: Math.PI / 2 },
          { x: 82, z: 118, rot: -Math.PI / 2 },
          { x: -120, z: 14, rot: 0.4 },
          { x: 24, z: 54, rot: -Math.PI / 3 },
          { x: -84, z: -8, rot: Math.PI / 4 },
          { x: 88, z: -128, rot: -0.5 },
          { x: -58, z: 116, rot: Math.PI / 2 },
        ]
      : [
          { x: VILLAGE_LAKE.x - 19, z: VILLAGE_LAKE.z - 3, rot: faceLake(VILLAGE_LAKE.x - 19, VILLAGE_LAKE.z - 3) },
          { x: VILLAGE_LAKE.x - 19, z: VILLAGE_LAKE.z + 3, rot: faceLake(VILLAGE_LAKE.x - 19, VILLAGE_LAKE.z + 3) },
          { x: VILLAGE_LAKE.x + 10, z: VILLAGE_LAKE.z - 13.5, rot: faceLake(VILLAGE_LAKE.x + 10, VILLAGE_LAKE.z - 13.5) },
          { x: VILLAGE_LAKE.x + 17.5, z: VILLAGE_LAKE.z + 5, rot: faceLake(VILLAGE_LAKE.x + 17.5, VILLAGE_LAKE.z + 5) },
        ];

    const fmBaseY = isRainy ? 0.03 : 0.16;
    const fmLocalWaterY = (isRainy ? 0.34 : 0.3) - fmBaseY;
    fishermanSpots.forEach((fs, idx) => {
      const fm = createFishermanNpc(idx, fmLocalWaterY);
      fm.position.set(fs.x, fmBaseY, fs.z);
      fm.rotation.y = fs.rot;
      this.scene.add(fm);
      this.fishermanGroups.push(fm);
    });

    // Rich Indian Village enrichment (applied strictly to Village Map, preserving Rainy untouched)
    if (!isRainy) {
      this.villageActivity = populateVillageWorldDetails(this.scene, this.graphicsQuality, {
        registerObstacle: (kind, x, z, r, maxY) => this.registerObstacle(kind, x, 0, z, r, 0, maxY),
        addCropPatch: (kind, x, z, w, d) => {
          const patchInlets = x === 8 && z === -84 ? getCropFieldInlets('extra_gehu_ne') : undefined;
          const patch = createCropField(kind, w, d, false, patchInlets);
          patch.position.set(x, 0.02, z);
          this.scene.add(patch);
        },
        addBanyanTree: (x, z, scale) => {
          const spot = this.findClearTreeSpot(
            x,
            z,
            2.8 * scale,
            (cx, cz) => distanceToNearestVillageRoad(cx, cz) > 4.0 && !isNearIrrigationCanal(cx, cz, 2.8)
          );
          if (!spot) return;
          const t = createCartoonBanyanTree(scale);
          t.position.set(spot.x, 0, spot.z);
          t.rotation.y = spot.x * 0.37 + spot.z * 0.19;
          this.scene.add(t);
          this.registerObstacle('tree', spot.x, 0, spot.z, 2.8 * scale, 0, 10.2 * scale);
          this.registerTreePhysics(t, spot.x, spot.z, 2.8 * scale, 10.2 * scale);
        },
        addMangoTree: (x, z, scale) => {
          const spot = this.findClearTreeSpot(
            x,
            z,
            2.6 * scale,
            (cx, cz) => distanceToNearestVillageRoad(cx, cz) > 3.6 && !isNearIrrigationCanal(cx, cz, 2.8)
          );
          if (!spot) return;
          const t = createFruitTree('aam', scale);
          t.position.set(spot.x, 0, spot.z);
          t.rotation.y = spot.x * 0.41 + spot.z * 0.29;
          this.scene.add(t);
          this.registerObstacle('tree', spot.x, 0, spot.z, 2.6 * scale, 0, 8.2 * scale);
          this.registerTreePhysics(t, spot.x, spot.z, 2.6 * scale, 8.2 * scale);
        },
        addFruitTree: (kind, x, z, scale, heightScale = 1.0) => {
          const rad =
            kind === 'kela' || kind === 'papita' || kind === 'nariyal' || kind === 'ashoka'
              ? 1.35 * scale
              : 2.5 * scale;
          const spot = this.findClearTreeSpot(
            x,
            z,
            rad,
            (cx, cz) => distanceToNearestVillageRoad(cx, cz) > 3.6 && !isNearIrrigationCanal(cx, cz, 2.8)
          );
          if (!spot) return;
          const t = createFruitTree(kind, scale);
          t.position.set(spot.x, 0, spot.z);
          t.scale.set(scale, scale * heightScale, scale);
          t.rotation.y = spot.x * 0.43 + spot.z * 0.31;
          this.scene.add(t);
          const hMax =
            (kind === 'nariyal'
              ? 12.5
              : kind === 'ashoka'
                ? 10.6
                : kind === 'jamun' || kind === 'kathal' || kind === 'peepal' || kind === 'neem'
                  ? 9.2
                  : 7.5) *
            scale *
            heightScale;
          this.registerObstacle('tree', spot.x, 0, spot.z, rad, 0, hMax);
          this.registerTreePhysics(t, spot.x, spot.z, rad, hMax);
        },
        addChaiTapri: (x, z, rotY) => {
          const tapri = createChaiTapri();
          tapri.position.set(x, 0, z);
          tapri.rotation.y = rotY;
          this.scene.add(tapri);
          this.registerObstacle('house', x, 0, z, 1.8, 0, 3.2);
        },
        addSmallTemple: (x, z, rotY) => {
          const t = createCartoonTemple('gawn', false, false);
          t.scale.setScalar(0.78);
          t.position.set(x, 0, z);
          t.rotation.y = rotY;
          this.scene.add(t);
          this.registerObstacle('house', x, 0, z, 3.8, 0, 10.5);
        },
        addWell: (x, z) => {
          const w = createCartoonWell();
          w.position.set(x, 0, z);
          this.scene.add(w);
          this.registerObstacle('house', x, 0, z, 2.1, 0, 4.0);
        },
        addHandpump: (x, z, rotY) => {
          const hpMesh = createDesiHandpump();
          hpMesh.position.set(x, 0, z);
          hpMesh.rotation.y = rotY;
          this.scene.add(hpMesh);
        },
        addStreetLamp: (x, z, rotY) => {
          const lamp = createStreetLamp(false);
          lamp.position.set(x, 0, z);
          lamp.rotation.y = rotY;
          this.scene.add(lamp);
          const bulb = lamp.getObjectByName('lampBulb') as THREE.Mesh | undefined;
          if (bulb && bulb.material instanceof THREE.MeshStandardMaterial) {
            this.streetLampBulbs.push(bulb.material);
          }
        },
      });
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
      if (Math.hypot(cx - this.playerPos.x, cz - this.playerPos.z) < 22) {
        cx += cx >= this.playerPos.x ? 24 : -24;
      }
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
      if (Math.hypot(bx - this.playerPos.x, bz - this.playerPos.z) < 20) {
        bz += bz >= this.playerPos.z ? 22 : -22;
      }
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

  private getCameraForwardYaw(): number {
    this.camera.getWorldDirection(_vecA);
    const lenXZ = Math.hypot(_vecA.x, _vecA.z);
    if (lenXZ > 0.01) {
      return Math.atan2(-_vecA.x, -_vecA.z);
    }
    return this.playerRot.y;
  }

  public setJoystickActive(active: boolean) {
    if (active) {
      if (!this.isJoystickActive) {
        this.dragRefYaw = this.cameraMode === 'top' ? 0 : this.getCameraForwardYaw();
      }
      this.isJoystickActive = true;
      return;
    }

    const wasActive = this.isJoystickActive;
    this.isJoystickActive = false;
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.smoothTouchMove.x = 0;
    this.smoothTouchMove.y = 0;

    if (wasActive) {
      // Lock player & joystick reference straight along current facing direction so next forward push continues straight!
      const yaw = this.playerRot.y;
      this.targetHeading = yaw;
      this.dragRefYaw = yaw;
      this.playerRot.z = 0;
      this.playerRot.x = 0;

      // Strip sideways crabbing drift while retaining clean straight-ahead glide momentum
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const forwardSpeed = Math.max(0, this.playerVel.x * fwdX + this.playerVel.z * fwdZ);
      this.playerVel.x = fwdX * forwardSpeed;
      this.playerVel.z = fwdZ * forwardSpeed;
      this.joystickStraightenedAt = performance.now();
    }
  }

  private initPlayer() {
    this.playerGroup = createPlayerGlider();
    if (this.pendingRandomSpawn) {
      const spawn = pickSafeRandomPlayerSpawn(this.collisionWorld, {
        mapBound: this.mapBound,
        blueCenterX: this.blueCenterX,
        blueCenterZ: this.blueCenterZ,
        blueRadius: this.blueRadius,
        spawnY: 8.5,
        edgeMargin: 24,
        clearanceRadius: 4.8,
        prevX: this.lastSpawnPos?.x,
        prevZ: this.lastSpawnPos?.z,
      });
      this.playerPos.set(spawn.x, 8.5, spawn.z);
      this.playerVel.set(0, 0, 0);
      this.playerRot.set(0, spawn.yaw, 0, 'YXZ');
      this.targetHeading = spawn.yaw;
      this.dragRefYaw = spawn.yaw;
      this.keyRefYaw = spawn.yaw;
      this.lastSpawnPos = { x: spawn.x, z: spawn.z };
      this.currentHeadingDeg = (((-spawn.yaw * 180) / Math.PI) % 360 + 360) % 360;
      this.pendingRandomSpawn = false;
    } else {
      const safeMax = this.mapBound - 12;
      this.playerPos.x = Math.max(-safeMax, Math.min(safeMax, this.playerPos.x));
      this.playerPos.z = Math.max(-safeMax, Math.min(safeMax, this.playerPos.z));
      this.playerPos.y = Math.max(8.5, this.playerPos.y);
      this.dragRefYaw = this.playerRot.y;
      this.keyRefYaw = this.playerRot.y;
    }
    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.copy(this.playerRot);
    this.playerGroup.scale.set(1, 1, 1);

    // Snap camera cleanly behind the player's facing direction right on spawn
    const fwdX = -Math.sin(this.playerRot.y);
    const fwdZ = -Math.cos(this.playerRot.y);
    this.camera.position.set(
      this.playerPos.x - fwdX * 14.5,
      this.playerPos.y + 9.2,
      this.playerPos.z - fwdZ * 14.5
    );
    this.camera.lookAt(
      this.playerPos.x + fwdX * 5.5,
      this.playerPos.y + 0.4,
      this.playerPos.z + fwdZ * 5.5
    );

    // Spinning cartoon dizzy stars ring shown above the fallen player!
    const dizzyGroup = new THREE.Group();
    const starGeo = new THREE.OctahedronGeometry(0.24, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    const ringGeo = new THREE.TorusGeometry(1.15, 0.04, 6, 20);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb, transparent: true, opacity: 0.72 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    dizzyGroup.add(ring);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(a) * 1.15, 0.1, Math.sin(a) * 1.15);
      dizzyGroup.add(star);
    }
    dizzyGroup.position.set(0, 2.3, 0);
    dizzyGroup.visible = false;
    this.dizzyStarsGroup = dizzyGroup;
    this.playerGroup.add(dizzyGroup);

    this.scene.add(this.playerGroup);
  }

  private generateStratifiedPositions(count: number, minSpread = 12): Array<{ x: number; z: number }> {
    const positions: Array<{ x: number; z: number }> = [];
    const safeBound = this.mapBound - 14;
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
      if (Math.hypot(x - this.playerPos.x, z - this.playerPos.z) < minSpread * 0.65) {
        x += x >= this.playerPos.x ? minSpread * 0.7 : -minSpread * 0.7;
      }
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

    // 7 ultra-fast InstancedMesh layers for 250-500 animated realistic 3D people!
    const bodyGeo = new THREE.CylinderGeometry(0.31, 0.43, 1.06, 10);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 });
    this.instBody = new THREE.InstancedMesh(bodyGeo, bodyMat, humanCount);

    const headGeo = new THREE.SphereGeometry(0.28, 12, 10);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.56, metalness: 0.02 });
    this.instHead = new THREE.InstancedMesh(headGeo, headMat, humanCount);

    const limbGeo = new THREE.CapsuleGeometry(0.085, 0.42, 4, 6);
    const armMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    this.instArmL = new THREE.InstancedMesh(limbGeo, armMat, humanCount);
    this.instArmR = new THREE.InstancedMesh(limbGeo, armMat, humanCount);

    const legGeo = new THREE.CapsuleGeometry(0.095, 0.44, 4, 6);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });
    this.instLegL = new THREE.InstancedMesh(legGeo, legMat, humanCount);
    this.instLegR = new THREE.InstancedMesh(legGeo, legMat, humanCount);

    const weapGeo = new THREE.BoxGeometry(0.12, 0.95, 0.12);
    const weapMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
    this.instWeapon = new THREE.InstancedMesh(weapGeo, weapMat, humanCount);

    const castMobShadow = !this.isSoftwareGl && GRAPHICS_PRESETS[this.graphicsQuality].shadowsEnabled;
    [this.instBody, this.instHead, this.instArmL, this.instArmR, this.instLegL, this.instLegR, this.instWeapon].forEach((m) => {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = castMobShadow;
      m.receiveShadow = castMobShadow;
      this.scene.add(m);
    });

    const weapons: Array<'chappal' | 'laathi' | 'jhaadu'> = ['chappal', 'laathi', 'jhaadu'];
    const vipCount = this.isDailyMode && this.dailyModifier.id === 'vip_baraat' ? 8 : 4;
    const speedFactor = this.isDailyMode && this.dailyModifier.id === 'mirchi_turbo' ? 1.35 : 1.0;

    for (let i = 0; i < humanCount; i++) {
      const pos = spots[i];
      this.collisionWorld.findSafePosition(pos.x, pos.z, 0.72, MASK_NPC_SOLID, this.mapBound - 8, this._sweepOut);
      const sx = this._sweepOut.x;
      const sz = this._sweepOut.z;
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
        x: sx,
        y: 0,
        z: sz,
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

    // Rainy Map ONLY: Muddy patches, puddles, footprints, raindrop ripples/splashes & colorful NPC umbrellas
    if (this.mode === 'rainy') {
      this.rainyAtm = createRainyAtmosphere(this.scene, humanCount, this.graphicsQuality);
    }

    // Mode-Authentic Traffic & Animals:
    // Village/Rainy -> Tractor, Bail-Gadi, Tanga, Cycle (NO city autos/cars/buses/trucks!)
    // City/Night    -> Auto, Motorbike, Car, City Bus, Highway Truck (NO village vehicles!)
    // Mela          -> Festive mix of Auto, Tanga, Cycle, Motorbike around Mela promenades!
    const vehicleDefs: Array<{ type: VehicleNPCType; name: string }> =
      this.mode === 'village'
        ? [
            ...Array.from({ length: 7 }, (_, i) => ({ type: 'tractor' as const, name: `Desi Tractor #${i + 1}` })),
            ...Array.from({ length: 7 }, (_, i) => ({ type: 'bailgadi' as const, name: `Bail-Gadi #${i + 1}` })),
            ...Array.from({ length: 6 }, (_, i) => ({ type: 'tanga' as const, name: `Ghoda Tanga #${i + 1}` })),
            ...Array.from({ length: 8 }, (_, i) => ({ type: 'cycle' as const, name: `Atlas Cycle #${i + 1}` })),
          ]
        : this.mode === 'rainy'
        ? [
            ...Array.from({ length: 5 }, (_, i) => ({ type: 'tractor' as const, name: `Desi Tractor #${i + 1}` })),
            ...Array.from({ length: 5 }, (_, i) => ({ type: 'bailgadi' as const, name: `Bail-Gadi #${i + 1}` })),
            ...Array.from({ length: 5 }, (_, i) => ({ type: 'tanga' as const, name: `Ghoda Tanga #${i + 1}` })),
            ...Array.from({ length: 6 }, (_, i) => ({ type: 'cycle' as const, name: `Atlas Cycle #${i + 1}` })),
          ]
        : this.mode === 'mela'
        ? [
            ...Array.from({ length: 4 }, (_, i) => ({ type: 'auto' as const, name: `Mela Auto #${i + 1}` })),
            ...Array.from({ length: 3 }, (_, i) => ({ type: 'tanga' as const, name: `Shahi Tanga #${i + 1}` })),
            ...Array.from({ length: 4 }, (_, i) => ({ type: 'cycle' as const, name: `Cycle #${i + 1}` })),
            ...Array.from({ length: 3 }, (_, i) => ({ type: 'bike' as const, name: `Bike #${i + 1}` })),
          ]
        : [
            ...Array.from({ length: 7 }, (_, i) => ({ type: 'auto' as const, name: `Auto #${i + 1}` })),
            ...Array.from({ length: 7 }, (_, i) => ({ type: 'bike' as const, name: `City Bike #${i + 1}` })),
            ...Array.from({ length: 6 }, (_, i) => ({ type: 'cycle' as const, name: `City Cycle #${i + 1}` })),
            ...Array.from({ length: 6 }, (_, i) => ({ type: 'car' as const, name: `City Car #${i + 1}` })),
            ...Array.from({ length: 4 }, (_, i) => ({ type: 'bus' as const, name: `City Express Bus #${i + 1}` })),
            ...Array.from({ length: 4 }, (_, i) => ({ type: 'truck' as const, name: `Highway Truck #${i + 1}` })),
          ];

    const animalDefs: Array<{ type: 'bakra' | 'cow' | 'tommy'; name: string }> =
      this.mode === 'village' || this.mode === 'rainy'
        ? [
            ...Array.from({ length: 12 }, (_, i) => ({ type: 'bakra' as const, name: `Bakra #${i + 1}` })),
            ...Array.from({ length: 10 }, (_, i) => ({ type: 'cow' as const, name: `Gauri Gai #${i + 1}` })),
            ...Array.from({ length: 8 }, (_, i) => ({ type: 'tommy' as const, name: `Tommy #${i + 1}` })),
          ]
        : this.mode === 'mela'
        ? [
            ...Array.from({ length: 6 }, (_, i) => ({ type: 'bakra' as const, name: `Bakra #${i + 1}` })),
            ...Array.from({ length: 5 }, (_, i) => ({ type: 'tommy' as const, name: `Tommy #${i + 1}` })),
          ]
        : [
            ...Array.from({ length: 6 }, (_, i) => ({ type: 'tommy' as const, name: `Tommy #${i + 1}` })),
            ...Array.from({ length: 4 }, (_, i) => ({ type: 'cow' as const, name: `Gauri Gai #${i + 1}` })),
          ];

    // Build Left-Hand Traffic Road Routes for EVERY map so vehicles obey real road lanes!
    const buildMapTrafficRoutes = (): Array<Array<{ x: number; z: number }>> => {
      if (this.mode === 'village' || this.mode === 'rainy') {
        return getVillageVehicleTrafficLoops();
      }

      if (this.mode === 'mela') {
        const midLoop = [
          { x: 65, z: -65 },
          { x: 65, z: 65 },
          { x: -65, z: 65 },
          { x: -65, z: -65 },
        ];
        const outerLoop = [
          { x: 112, z: -112 },
          { x: 112, z: 112 },
          { x: -112, z: 112 },
          { x: -112, z: -112 },
        ];
        return [midLoop, outerLoop];
      }

      // City / Night structured avenue loops
      const innerGrid = [
        { x: 64, z: -64 },
        { x: 64, z: 64 },
        { x: -64, z: 64 },
        { x: -64, z: -64 },
      ];
      const outerRing = [
        { x: 114, z: -114 },
        { x: 114, z: 114 },
        { x: -114, z: 114 },
        { x: -114, z: -114 },
      ];
      const crossLoop: Array<{ x: number; z: number }> = [
        { x: 0, z: -114 },
        { x: 0, z: -22 },
      ];
      for (let a = -Math.PI / 2 + 0.35; a <= Math.PI / 2 - 0.35; a += 0.4) {
        crossLoop.push({ x: Math.cos(a) * 18.5, z: Math.sin(a) * 18.5 });
      }
      crossLoop.push({ x: 0, z: 22 }, { x: 0, z: 114 }, { x: 64, z: 114 }, { x: 64, z: -114 });
      const westCrossLoop: Array<{ x: number; z: number }> = [
        { x: -114, z: 0 },
        { x: -22, z: 0 },
      ];
      for (let a = Math.PI; a <= Math.PI * 1.9; a += 0.4) {
        westCrossLoop.push({ x: Math.cos(a) * 18.5, z: Math.sin(a) * 18.5 });
      }
      westCrossLoop.push({ x: 22, z: 0 }, { x: 114, z: 0 }, { x: 114, z: 64 }, { x: -114, z: 64 });
      return [innerGrid, outerRing, crossLoop, westCrossLoop];
    };

    const trafficRoutes = buildMapTrafficRoutes();
    const carPalette = [0xf8fafc, 0x0284c7, 0xfacc15, 0xdc2626, 0x94a3b8];
    const bikePalette = [0xdc2626, 0x1d4ed8, 0x16a34a, 0xf97316, 0x111827];
    const cyclePalette = [0x0284c7, 0x16a34a, 0xf97316, 0xdc2626, 0x7c3aed];

    vehicleDefs.forEach((def, idx) => {
      const isOffRoadRuralCart =
        (this.mode === 'village' || this.mode === 'rainy') &&
        (def.type === 'bailgadi' || def.type === 'tanga');
      const route = trafficRoutes[idx % trafficRoutes.length];
      const segIdx = Math.floor((idx / Math.max(1, vehicleDefs.length)) * route.length) % route.length;
      const dir: 1 | -1 = idx % 2 === 0 ? 1 : -1;
      const laneOffset = this.mode === 'village' || this.mode === 'rainy' ? 1.55 : 2.6;
      const nextSeg = (segIdx + (dir === 1 ? 1 : route.length - 1)) % route.length;
      const pA = route[segIdx];
      const pB = route[nextSeg];
      const segLen = Math.hypot(pB.x - pA.x, pB.z - pA.z) || 1;
      const tx = (pB.x - pA.x) / segLen;
      const tz = (pB.z - pA.z) / segLen;
      const leftX = tz;
      const leftZ = -tx;
      let sx = pA.x + (pB.x - pA.x) * 0.35 + leftX * laneOffset;
      let sz = pA.z + (pB.z - pA.z) * 0.35 + leftZ * laneOffset;
      let startRot = Math.atan2(tx, tz);

      // In Gaon/Rainy, only bailgadi & tanga travel across open countryside ground outside roads, fields, lake, huts, bazaar & canal
      if (isOffRoadRuralCart) {
        const ruralSlots = this.generateStratifiedPositions(24, 20);
        for (let rs = 0; rs < ruralSlots.length; rs++) {
          const cand = ruralSlots[(idx + rs) % ruralSlots.length];
          if (distanceToNearestVillageRoad(cand.x, cand.z) < 4.5) continue;
          if (this.mode === 'village' && isNearIrrigationCanal(cand.x, cand.z, 3.8)) continue;
          let blocked = false;
          for (const cf of VILLAGE_CROP_FIELDS) {
            if (Math.abs(cand.x - cf.x) < cf.w * 0.5 + 4 && Math.abs(cand.z - cf.z) < cf.d * 0.5 + 4) { blocked = true; break; }
          }
          if (!blocked) {
            for (const pf of VILLAGE_PLOWED_FIELDS) {
              if (Math.abs(cand.x - pf.x) < pf.w * 0.5 + 4 && Math.abs(cand.z - pf.z) < pf.d * 0.5 + 4) { blocked = true; break; }
            }
          }
          if (!blocked) {
            for (const h of VILLAGE_HUTS) {
              if (Math.hypot(cand.x - h.x, cand.z - h.z) < 7.5) { blocked = true; break; }
            }
          }
          if (blocked) continue;
          if (Math.abs(cand.x - VILLAGE_BAZAAR.x) < VILLAGE_BAZAAR.w * 0.6 + 4 && Math.abs(cand.z - VILLAGE_BAZAAR.z) < VILLAGE_BAZAAR.d * 0.6 + 4) continue;
          if (Math.hypot((cand.x - VILLAGE_LAKE.x) / (VILLAGE_LAKE.rx + 5), (cand.z - VILLAGE_LAKE.z) / (VILLAGE_LAKE.rz + 5)) < 1) continue;
          sx = cand.x;
          sz = cand.z;
          startRot = Math.random() * Math.PI * 2;
          break;
        }
      }

      let mesh: THREE.Group;
      let hp = 240;
      let scoreVal = 220;
      let spd = 7.2;

      switch (def.type) {
        case 'tractor':
          mesh = createVillageTractor(idx);
          hp = 300;
          scoreVal = 260;
          spd = 5.4;
          break;
        case 'bailgadi':
          mesh = createMovingBailGadi();
          hp = 240;
          scoreVal = 200;
          spd = 3.6;
          break;
        case 'tanga':
          mesh = createHorseTanga();
          hp = 200;
          scoreVal = 220;
          spd = 6.4;
          break;
        case 'cycle':
          mesh = createDesiCycle(cyclePalette[idx % cyclePalette.length]);
          hp = 110;
          scoreVal = 150;
          spd = 7.4;
          break;
        case 'bike':
          mesh = createCityMotorbike(bikePalette[idx % bikePalette.length]);
          hp = 140;
          scoreVal = 180;
          spd = 9.6;
          break;
        case 'car':
          mesh = createCityCar(carPalette[idx % carPalette.length]);
          hp = 280;
          scoreVal = 250;
          spd = 8.8;
          break;
        case 'bus':
          mesh = createCityBus();
          hp = 380;
          scoreVal = 340;
          spd = 6.4;
          break;
        case 'truck':
          mesh = createCityTruck();
          hp = 420;
          scoreVal = 380;
          spd = 5.8;
          break;
        default:
          mesh = createAutoRickshaw();
          hp = 240;
          scoreVal = 220;
          spd = 7.5;
          break;
      }

      const startY = this.mode === 'rainy' ? 0.14 : 0.04;
      mesh.position.set(sx, startY, sz);
      mesh.rotation.y = startRot;
      this.scene.add(mesh);

      const id = `veh-${idx}-${def.type}`;
      // Heavy & motorized vehicles stay locked to road traffic routes; bailgadi/tanga roam open village ground!
      if (!isOffRoadRuralCart) {
        this.vehicleTraffic.set(id, {
          points: route,
          segIdx,
          t: 0.35,
          dir,
          laneOffset,
        });
      }
      this.npcMeshes.set(id, mesh);
      const vehEntity: NPCEntity = {
        id,
        type: def.type,
        name: def.name,
        gender: 'male',
        x: sx,
        y: startY,
        z: sz,
        vx: 0,
        vz: 0,
        rotY: startRot,
        targetRotY: startRot,
        hp,
        maxHp: hp,
        scoreValue: scoreVal,
        speed: spd,
        isAngry: false,
        angryTimer: 0,
        dialogue: '',
        dialogueTimer: 0,
        walkCycle: Math.random() * Math.PI * 2,
        isHit: false,
        hitTimer: 0,
      };
      this.npcs.push(vehEntity);
      this.vehicleNpcs.push(vehEntity);
    });

    const animalSpots = this.generateStratifiedPositions(animalDefs.length, 16);
    animalDefs.forEach((def, idx) => {
      const p = animalSpots[idx];
      let mesh: THREE.Group;
      let scoreVal = 120;
      if (def.type === 'bakra') { mesh = createCartoonGoat(); scoreVal = 140; }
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
        gender: def.type === 'tommy' ? 'male' : 'female',
        x: p.x, y: 0, z: p.z, vx: 0, vz: 0,
        rotY: Math.random() * Math.PI * 2,
        targetRotY: Math.random() * Math.PI * 2,
        hp: 120,
        maxHp: 120,
        scoreValue: scoreVal,
        speed: def.type === 'tommy' ? 4.8 : def.type === 'bakra' ? 3.2 : 1.5,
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
      const spd = n.actualSpeed ?? Math.hypot(n.vx, n.vz);
      const isMoving = spd > 0.25;
      const react = this.isBeaten && n.isAngry ? (n.slapstickKind ?? 'bonk') : null;
      const swing = isMoving || react
        ? Math.sin(n.walkCycle) * (n.isAngry ? 0.85 : Math.min(0.55, 0.15 + spd * 0.18))
        : Math.sin(n.walkCycle * 0.25) * 0.05;
      const bank = n.bankTilt ?? 0;

      let bobY = n.y + (isMoving ? Math.abs(Math.sin(n.walkCycle)) * (n.isAngry ? 0.15 : 0.05) : 0);
      let torsoPitch = n.isAngry ? 0.14 : Math.min(0.08, spd * 0.02);
      let armLX = swing;
      let armLZ = 0.15;
      let armRX = n.isAngry ? -2.2 + Math.sin(n.walkCycle * 1.6) * 0.7 : -swing;
      let armRZ = -0.15;
      let showWeapon = n.isAngry;

      // Playful non-graphic cartoon slapstick reactions around the fallen player!
      if (react === 'laugh') {
        bobY = n.y + Math.abs(Math.sin(n.walkCycle * 1.4)) * 0.22;
        torsoPitch = -0.26 + Math.sin(n.walkCycle * 2.2) * 0.16; // Belly-laugh lean back!
        armLX = -0.9 + Math.sin(n.walkCycle * 2.1) * 0.35;
        armRX = -0.9 - Math.sin(n.walkCycle * 2.1) * 0.35;
        armLZ = 0.45;
        armRZ = -0.45;
        showWeapon = false;
      } else if (react === 'point') {
        bobY = n.y + Math.abs(Math.sin(n.walkCycle * 1.0)) * 0.18;
        torsoPitch = 0.18;
        armRX = -1.55 + Math.sin(n.walkCycle * 1.9) * 0.14; // Point straight at fallen hero!
        armLX = -0.6 + Math.sin(n.walkCycle * 1.8) * 0.25;
        showWeapon = false;
      } else if (react === 'bounce') {
        bobY = n.y + Math.abs(Math.sin(n.walkCycle * 1.5)) * 0.48; // Joyful hop!
        armLX = -2.6 + Math.sin(n.walkCycle * 1.5) * 0.2;
        armRX = -2.6 - Math.sin(n.walkCycle * 1.5) * 0.2;
        armLZ = 0.5;
        armRZ = -0.5;
        showWeapon = false;
      } else if (react === 'wave') {
        armLX = -2.3;
        armRX = -2.3;
        armLZ = 0.3 + Math.sin(n.walkCycle * 2.4) * 0.45;
        armRZ = -0.3 + Math.sin(n.walkCycle * 2.4) * 0.45;
        showWeapon = false;
      }

      const sinR = Math.sin(n.rotY);
      const cosR = Math.cos(n.rotY);

      // Torso
      _dummy.position.set(n.x, bobY + 1.05, n.z);
      _dummy.rotation.set(torsoPitch, n.rotY, bank);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instBody.setMatrixAt(i, _dummy.matrix);

      // Head
      _dummy.position.set(n.x, bobY + 1.85, n.z);
      _dummy.rotation.set(react === 'laugh' ? -0.25 + Math.sin(n.walkCycle * 2.5) * 0.12 : 0, n.rotY, bank * 0.6);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instHead.setMatrixAt(i, _dummy.matrix);

      // Left Arm (side offset using facing vector)
      _dummy.position.set(n.x - cosR * 0.46, bobY + (react === 'bounce' || react === 'wave' ? 1.42 : 1.15), n.z + sinR * 0.46);
      _dummy.rotation.set(armLX, n.rotY, armLZ);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instArmL.setMatrixAt(i, _dummy.matrix);

      // Right Arm (raises high when angry/mobbing or points/laughs!)
      _dummy.position.set(n.x + cosR * 0.46, bobY + (n.isAngry || react === 'bounce' || react === 'wave' ? 1.48 : 1.15), n.z - sinR * 0.46);
      _dummy.rotation.set(armRX, n.rotY, armRZ);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instArmR.setMatrixAt(i, _dummy.matrix);

      // Right-hand Weapon (chappal / laathi / jhaadu) visible & swinging when angry bonk!
      if (showWeapon) {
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
      const legSwing = isMoving ? swing * 0.85 : 0;
      _dummy.position.set(n.x - cosR * 0.2, bobY + 0.32, n.z + sinR * 0.2);
      _dummy.rotation.set(-legSwing, n.rotY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instLegL.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(n.x + cosR * 0.2, bobY + 0.32, n.z - sinR * 0.2);
      _dummy.rotation.set(legSwing, n.rotY, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.instLegR.setMatrixAt(i, _dummy.matrix);

      // Sync colorful umbrella tightly to NPC's right hand (Rainy Map only)
      if (this.rainyAtm) {
        setNpcUmbrellaMatrix(this.rainyAtm, i, n.x, bobY, n.z, n.rotY, n.walkCycle, n.isAngry);
      }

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
    if (this.rainyAtm) commitUmbrellaMatrices(this.rainyAtm);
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
      this.setJoystickActive(false);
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
    if (w === 'rocket' && this.rocketDisabledTimer > 0) {
      this.onToast?.(`🚀 Rocket ${Math.ceil(this.rocketDisabledTimer)}s ke liye disabled hai!`, true);
      return;
    }
    if (w === 'triple' && this.tripleDisabledTimer > 0) {
      this.onToast?.(`🔥 Triple ${Math.ceil(this.tripleDisabledTimer)}s ke liye disabled hai!`, true);
      return;
    }
    this.activeWeapon = w;
    this.onToast?.(`Weapon: ${w.toUpperCase()} CHAPPAL!`);
  }

  public toggleCamera() {
    if (this.cameraMode === 'third') this.cameraMode = 'top';
    else if (this.cameraMode === 'top') this.cameraMode = 'chappal';
    else this.cameraMode = 'third';
    this.onToast?.(`Camera: ${this.cameraMode.toUpperCase()}`);
  }

  private ensureValidActiveWeapon() {
    if (this.activeWeapon === 'rocket' && this.rocketDisabledTimer > 0) {
      this.activeWeapon = 'hawai';
    } else if (this.activeWeapon === 'triple' && this.tripleDisabledTimer > 0) {
      this.activeWeapon = 'hawai';
    }
  }

  private consumeWeaponUse(firedWeapon: WeaponType) {
    const rapidFactor = this.rapidTimer > 0 ? 0.72 : 1.0;
    this.throwCooldown =
      (firedWeapon === 'triple' ? 0.6 : firedWeapon === 'rocket' ? 0.54 : 0.46) * rapidFactor;

    if (firedWeapon === 'triple') {
      this.tripleUses++;
      if (this.tripleUses >= 10) {
        this.tripleUses = 10;
        this.tripleDisabledTimer = 20.0;
        this.activeWeapon = 'hawai';
        this.onToast?.('🔥 TRIPLE 10 BAAR USE HO GAYA! 20s ke liye disabled!', true);
      }
    } else if (firedWeapon === 'rocket') {
      this.rocketUses++;
      if (this.rocketUses >= 10) {
        this.rocketUses = 10;
        this.rocketDisabledTimer = 15.0;
        this.activeWeapon = 'hawai';
        this.onToast?.('🚀 ROCKET 10 BAAR USE HO GAYA! 15s ke liye disabled!', true);
      }
    }
  }

  // -------------------------------------------------------------
  // Tap-to-Throw Ballistics (with Mega Chappal & Rapid Fire support!)
  // -------------------------------------------------------------
  public throwAtTarget(clientX: number, clientY: number) {
    if (this.isBeaten || this.isLevelCleared || !this.isPlaying) return;
    if (this.throwCooldown > 0) return;

    this.ensureValidActiveWeapon();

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

    const firedWeapon = this.activeWeapon;
    soundManager.playThrow(firedWeapon);

    const rapidMult = this.rapidTimer > 0 ? 1.35 : 1.0;
    const megaMult = this.megaTimer > 0 ? 2.4 : 1.0;
    const throwId = this.throwIdCounter++;
    const projCount = firedWeapon === 'triple' ? 3 : 1;
    this.throwTrackers.set(throwId, {
      remaining: projCount,
      anyHit: false,
      isBomb: false,
      isAutoStorm: false,
      x: _targetVec.x,
      z: _targetVec.z,
    });

    if (firedWeapon === 'hawai') {
      this.launchProjectileToTarget('hawai', _targetVec, 42 * rapidMult, 48 * megaMult, 1.35 * (this.megaTimer > 0 ? 2.1 : 1), false, throwId);
    } else if (firedWeapon === 'rocket') {
      this.launchProjectileToTarget('rocket', _targetVec, 54 * rapidMult, 95 * megaMult, 1.5 * (this.megaTimer > 0 ? 2.0 : 1), false, throwId);
    } else {
      this.launchProjectileToTarget('triple', _targetVec, 42 * rapidMult, 48 * megaMult, 1.05 * (this.megaTimer > 0 ? 2.0 : 1), false, throwId);
      this.launchProjectileToTarget('triple', _targetVec.clone().add(new THREE.Vector3(-3.0, 0, 0)), 42 * rapidMult, 48 * megaMult, 1.05, false, throwId);
      this.launchProjectileToTarget('triple', _targetVec.clone().add(new THREE.Vector3(3.0, 0, 0)), 42 * rapidMult, 48 * megaMult, 1.05, false, throwId);
    }

    this.consumeWeaponUse(firedWeapon);
  }

  public throwActiveChappal() {
    if (this.isBeaten || this.isLevelCleared || !this.isPlaying) return;
    if (this.throwCooldown > 0) return;

    this.ensureValidActiveWeapon();
    const firedWeapon = this.activeWeapon;

    this.playerGroup.getWorldDirection(_forward);
    _forward.negate();
    _targetVec.copy(this.playerPos).addScaledVector(_forward, 26);
    _targetVec.y = 0.5;
    soundManager.playThrow(firedWeapon);
    const rapidMult = this.rapidTimer > 0 ? 1.35 : 1.0;
    const megaMult = this.megaTimer > 0 ? 2.4 : 1.0;
    const throwId = this.throwIdCounter++;
    const projCount = firedWeapon === 'triple' ? 3 : 1;
    this.throwTrackers.set(throwId, {
      remaining: projCount,
      anyHit: false,
      isBomb: false,
      isAutoStorm: false,
      x: _targetVec.x,
      z: _targetVec.z,
    });
    if (firedWeapon === 'triple') {
      this.launchProjectileToTarget('triple', _targetVec, 42 * rapidMult, 48 * megaMult, 1.05 * (this.megaTimer > 0 ? 2.0 : 1), false, throwId);
      this.launchProjectileToTarget('triple', _targetVec.clone().add(new THREE.Vector3(-3.0, 0, 0)), 42 * rapidMult, 48 * megaMult, 1.05, false, throwId);
      this.launchProjectileToTarget('triple', _targetVec.clone().add(new THREE.Vector3(3.0, 0, 0)), 42 * rapidMult, 48 * megaMult, 1.05, false, throwId);
    } else if (firedWeapon === 'rocket') {
      this.launchProjectileToTarget('rocket', _targetVec, 54 * rapidMult, 95 * megaMult, 1.5 * (this.megaTimer > 0 ? 2.0 : 1), false, throwId);
    } else {
      this.launchProjectileToTarget('hawai', _targetVec, 42 * rapidMult, 48 * megaMult, 1.3 * (this.megaTimer > 0 ? 2.1 : 1), false, throwId);
    }
    this.consumeWeaponUse(firedWeapon);
  }

  public throwBomb() {
    if (this.isBeaten || this.isLevelCleared || !this.isPlaying) return;
    if (this.bombVisibleTimer <= 0) {
      this.onToast?.('💣 Bomb abhi hidden hai! 5s random window ka intezaar karo!', true);
      return;
    }
    if (this.bombCooldown > 0) return;
    this.bombCooldown = 2.6;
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
    // Muzzle throw puff + sparks
    this.spawnSparks(
      this.playerPos.x,
      this.playerPos.y + 0.25,
      this.playerPos.z,
      type === 'rocket' ? '#f97316' : type === 'bomb' ? '#ef4444' : type === 'triple' ? '#38bdf8' : '#ffd166',
      type === 'rocket' ? 8 : 5
    );
  }

  // -------------------------------------------------------------
  // Mob Beatdown & Escape Mashing
  // -------------------------------------------------------------
  private triggerMobBeatdown(customAlert?: string) {
    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      this.playerPos.y = 8.5;
      this.playerVel.y = 14;
      this.fallPhase = 'recovering';
      this.recoverBounceTimer = 0.55;
      if (this.dizzyStarsGroup) this.dizzyStarsGroup.visible = false;
      this.shakeIntensity = 0.4;
      soundManager.playEscape();
      this.spawnSparks(this.playerPos.x, 3, this.playerPos.z, '#38bdf8', 22);
      this.onToast?.('🛡️ STEEL KAVACH SHIELD NE KUTAI SE BACHA LIYA!', false);
      return;
    }

    this.isBeaten = true;
    this.fallPhase = 'splat';
    this.fallImpactTimer = 0.42;
    this.fallLaughTimer = 1.6;
    this.escapeMeter = 6;
    this.beatTimer = 0;
    this.mobShoutTimer = 0.15;
    this.shakeIntensity = 0.65;
    if (this.dizzyStarsGroup) this.dizzyStarsGroup.visible = true;

    // Assign playful non-graphic cartoon slapstick reactions to nearby NPCs (including calm bystanders!)
    const reactionPool: SlapstickReactionKind[] = ['laugh', 'point', 'bounce', 'bonk', 'wave'];
    let alerted = 0;
    let ringIdx = 0;
    const enabledHitMemes = MEME_DIALOGUES.filter(
      (m) => m.enabled !== false && Boolean(m.audioUrl) && (m.role === 'hit' || m.role === 'both')
    );
    this.npcs.forEach((npc, idx) => {
      const dist = Math.hypot(npc.x - this.playerPos.x, npc.z - this.playerPos.z);
      if (dist < 46 || npc.isAngry) {
        npc.isAngry = true;
        npc.angryTimer = 18;
        npc.slapstickKind = reactionPool[(idx + ringIdx) % reactionPool.length];
        npc.attackAngleOffset = (ringIdx * 0.68) % (Math.PI * 2);
        ringIdx++;
        if (alerted < 5) {
          npc.dialogue = FALL_REACTION_DIALOGUES[(idx + alerted) % FALL_REACTION_DIALOGUES.length];
          npc.dialogueTimer = 2.8;
        } else if (alerted < 7 && enabledHitMemes.length > 0) {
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
    soundManager.playCartoonSplatBoing();
    soundManager.playCartoonCrowdLaugh();
    soundManager.playDhol(true);
    soundManager.playCrowdCommotion();
    soundManager.playMemeSound(isDark ? 'dhoom' : 'uthaLe', { force: true });
    const beatPool = [1, 3, 45, 46, 61, 74];
    soundManager.playMemeDialogueById(beatPool[Math.floor(Math.random() * beatPool.length)], {
      force: false,
      cooldownMs: 1100,
    });

    this.addFloatingText('DHADAAM! 😵', this.playerPos.x, this.playerPos.y + 2.6, this.playerPos.z, '#fde047');
    this.spawnSparks(this.playerPos.x, 0.7, this.playerPos.z, '#f59e0b', 16);
    this.spawnSparks(this.playerPos.x, 0.9, this.playerPos.z, '#e2e8f0', 14);
    this.spawnShockwaveRing(this.playerPos.x, 0.22, this.playerPos.z, '#fde047', 6.4, 0.55);

    this.onToast?.(
      customAlert || (isDark ? `🌑 ANDHERA KUTAI! ${alerted} LOG HAS RAHE HAIN (-${this.levelConfig.kutaiDmg} HP)!` : `🤣 ${alerted} LOG GHER KE HAS RAHE HAIN (-${this.levelConfig.kutaiDmg} HP)!`),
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
      this.fallPhase = 'recovering';
      this.recoverBounceTimer = 0.65;
      if (this.dizzyStarsGroup) this.dizzyStarsGroup.visible = false;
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

      // Immediately scatter & calm the entire mob clump safely outside solid obstacles!
      const scatterBound = this.mapBound - 8;
      this.npcs.forEach((npc) => {
        const dx = npc.x - this.playerPos.x;
        const dz = npc.z - this.playerPos.z;
        const d = Math.hypot(dx, dz);
        npc.isAngry = false;
        npc.angryTimer = 0;
        npc.slapstickKind = undefined;
        npc.dialogue = '';
        npc.dialogueTimer = 0;
        npc.y = isVehicleType(npc.type) && this.mode === 'rainy' ? 0.14 : 0;
        npc.vy = 0;
        npc.vx = 0;
        npc.vz = 0;
        npc.targetRotY = Math.random() * Math.PI * 2;
        if (d < 34) {
          const ang = d > 0.1 ? Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.9 : Math.random() * Math.PI * 2;
          const dist = 30 + Math.random() * 44;
          const rawX = this.playerPos.x + Math.cos(ang) * dist;
          const rawZ = this.playerPos.z + Math.sin(ang) * dist;
          this.collisionWorld.findSafePosition(rawX, rawZ, 0.7, MASK_NPC_SOLID, scatterBound, this._sweepOut);
          npc.x = this._sweepOut.x;
          npc.z = this._sweepOut.z;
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
    if (this.isLoading) {
      this.clock.getDelta();
      this.animFrameId = requestAnimationFrame(this.tick);
      return;
    }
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

    this.frameCounter++;
    this.sharedWaterTime.value += dt;
    // Animate non-shared jet water uniforms (water surface shaders share this.sharedWaterTime!)
    for (let i = 0; i < this.waterHandles.length; i++) {
      const tu = this.waterHandles[i].uniforms.uTime;
      if (tu !== this.sharedWaterTime) tu.value += dt;
    }
    if (this.volumetricRays && this.volumetricRays.group.visible) {
      this.volumetricRays.uniforms.uTime.value += dt;
    }
    if (this.instancedFoliage) {
      for (let i = 0; i < this.instancedFoliage.windUniforms.length; i++) {
        this.instancedFoliage.windUniforms[i].value += dt;
      }
    }
    const windStr =
      this.isDustStorm || this.windVec.lengthSq() > 0.5
        ? 2.15
        : this.rainyAtm
        ? 1.25 + this.rainyAtm.gustStrength * 0.9
        : this.mode === 'rainy'
        ? 1.65
        : 1.0;
    updateTreeWind(dt, windStr, this.windVec.x, this.windVec.y);
    updateCropWind(dt, windStr, this.windVec.x, this.windVec.y);
    this.updateTreePhysics(dt);
    if (this.cityActivity) {
      updateCityWorldActivity(this.cityActivity, dt, this.playerPos.x, this.playerPos.z);
    }
    if (this.villageLakeMesh) {
      this.lakeAnimTime += dt;
      updateVillageLake(this.villageLakeMesh, this.lakeAnimTime);
    }
    if (this.villageActivity) {
      updateVillageWorldActivity(this.villageActivity, dt, this.playerPos.x, this.playerPos.z);
    }
    if (this.rainyAtm) {
      updateRainyAtmosphere(this.rainyAtm, dt, this.playerPos.x, this.playerPos.z);
    }

    this.renderCurrentFrame();

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.animFrameId = requestAnimationFrame(this.tick);
  }

  private updateMelaRides(dt: number) {
    if (this.mode !== 'mela') return;
    this.melaRideClock += dt;
    const t = this.melaRideClock;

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
        h.position.y = 2.0 + Math.sin(t * 3.8 + idx * 0.9) * 0.45;
      });
    }
    if (this.melaPirate) {
      this.melaPirate.swingPivot.rotation.z = Math.sin(t * 1.45) * 0.78;
    }
    if (this.melaMaut) {
      this.melaMaut.vehicles.forEach((v) => {
        v.pivot.rotation.y += dt * v.speed;
      });
    }
    if (this.melaBreakDance) {
      this.melaBreakDance.turntable.rotation.y += dt * 1.7;
      this.melaBreakDance.clusters.forEach((cl) => {
        cl.rotation.y -= dt * 2.8;
      });
      this.melaBreakDance.cars.forEach((car, idx) => {
        car.rotation.y += dt * (3.6 + (idx % 3) * 0.8);
      });
    }
    if (this.melaDragon) {
      const len = this.melaDragon.cars.length;
      this.melaDragon.cars.forEach((car, idx) => {
        const u = ((t * 0.14 - idx * 0.042) % 1 + 1) % 1;
        const pos = this.melaDragon!.curve.getPointAt(u);
        const tan = this.melaDragon!.curve.getTangentAt(u);
        car.position.copy(pos);
        car.lookAt(pos.x + tan.x, pos.y + tan.y, pos.z + tan.z);
      });
      void len;
    }
    if (this.melaRanger) {
      this.melaRanger.armPivot.rotation.z = Math.sin(t * 1.25) * 1.18;
      this.melaRanger.gondolaDisc.rotation.y += dt * 2.4;
    }
    if (this.melaDropTower) {
      const cycle = t % 6.5;
      let y = 3.5;
      if (cycle < 3.4) {
        y = 3.5 + (cycle / 3.4) * 17.5;
      } else if (cycle < 4.5) {
        y = 21.0 + Math.sin((cycle - 3.4) * 12) * 0.12;
      } else if (cycle < 5.35) {
        const dropP = (cycle - 4.5) / 0.85;
        y = 21.0 - dropP * dropP * 17.5;
      } else {
        const bt = cycle - 5.35;
        y = 3.5 + Math.abs(Math.sin(bt * 8)) * 1.4 * Math.exp(-bt * 2.2);
      }
      this.melaDropTower.carriage.position.y = y;
      this.melaDropTower.carriage.rotation.y += dt * 0.65;
    }
    if (this.melaWaveSwinger) {
      this.melaWaveSwinger.canopyGroup.rotation.y += dt * 1.55;
      this.melaWaveSwinger.chairs.forEach((ch, idx) => {
        ch.rotation.z = 0.42 + Math.sin(t * 2.6 + idx * 0.55) * 0.14;
      });
    }
    if (this.melaOctopus) {
      this.melaOctopus.rotor.rotation.y += dt * 1.25;
      this.melaOctopus.arms.forEach((arm, idx) => {
        arm.rotation.z = Math.sin(t * 2.4 + idx * 1.05) * 0.36;
      });
      this.melaOctopus.pods.forEach((pod) => {
        pod.rotation.y -= dt * 2.2;
      });
    }
    if (this.melaToraTora) {
      this.melaToraTora.rotor.rotation.y += dt * 2.1;
      this.melaToraTora.armGroup.rotation.z = Math.sin(t * 2.3) * 0.52;
    }
    if (this.melaBumperCars) {
      const cars = this.melaBumperCars.cars;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        if (c.x < -6.3) { c.x = -6.3; c.vx = Math.abs(c.vx); }
        if (c.x > 6.3) { c.x = 6.3; c.vx = -Math.abs(c.vx); }
        if (c.z < -4.5) { c.z = -4.5; c.vz = Math.abs(c.vz); }
        if (c.z > 4.5) { c.z = 4.5; c.vz = -Math.abs(c.vz); }
        for (let j = i + 1; j < cars.length; j++) {
          const o = cars[j];
          const dx = c.x - o.x;
          const dz = c.z - o.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > 0.001 && d2 < 2.25) {
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const nz = dz / d;
            const push = (1.5 - d) * 0.5;
            c.x += nx * push;
            c.z += nz * push;
            o.x -= nx * push;
            o.z -= nz * push;
            const tvx = c.vx;
            const tvz = c.vz;
            c.vx = o.vx;
            c.vz = o.vz;
            o.vx = tvx;
            o.vz = tvz;
          }
        }
        c.mesh.position.set(c.x, 0.45, c.z);
        c.mesh.rotation.y = Math.atan2(c.vx, c.vz);
      }
    }
    if (this.melaDisco) {
      const dx = Math.sin(t * 1.45) * 7.8;
      const dy = 0.95 + Math.pow(dx / 8.4, 2) * 5.8;
      this.melaDisco.carriage.position.set(dx, dy, 0);
      this.melaDisco.carriage.rotation.z = Math.atan((2 * dx * 5.8) / (8.4 * 8.4));
      this.melaDisco.disc.rotation.y += dt * 3.4;
    }
    if (this.melaHaunted) {
      this.melaHaunted.ghosts.forEach((g, idx) => {
        const ang = t * 1.3 + idx * ((Math.PI * 2) / 3);
        g.position.set(Math.cos(ang) * 6.8, 2.2 + Math.sin(t * 3.1 + idx) * 0.9, Math.sin(ang) * 6.0);
        g.rotation.y = -ang;
      });
      this.melaHaunted.eyes.color.setHex(Math.sin(t * 9.0) > 0 ? 0x4ade80 : 0x22c55e);
    }
    if (this.melaToyTrain) {
      this.melaToyTrain.trainPivot.rotation.y += dt * 0.65;
      this.melaToyTrain.bogies.forEach((b, idx) => {
        b.position.y = 0.2 + Math.abs(Math.sin(t * 8 + idx * 0.7)) * 0.08;
      });
    }
    if (this.melaHeli) {
      this.melaHeli.rotor.rotation.y += dt * 1.35;
      this.melaHeli.arms.forEach((arm, idx) => {
        arm.rotation.z = 0.12 + Math.sin(t * 2.1 + idx * 1.05) * 0.28;
      });
      this.melaHeli.blades.forEach((bl) => {
        bl.rotation.y += dt * 18.0;
      });
    }
    if (this.melaBouncy) {
      this.melaBouncy.jumpers.forEach((j, idx) => {
        j.position.y = 1.7 + Math.abs(Math.sin(t * 3.6 + idx * 1.1)) * 1.9;
      });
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
    try {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) window.setTimeout(poll, 5);
          else { if (sync) gl.deleteSync(sync); window.setTimeout(cb, 60); }
        };
        window.setTimeout(poll, 5);
        return;
      }
    } catch {}
    window.setTimeout(cb, 32);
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
      const cx = Math.max(-this.mapBound + 12, Math.min(this.mapBound - 12, this.playerPos.x + Math.cos(a) * (12 + Math.random() * 10)));
      const cz = Math.max(-this.mapBound + 12, Math.min(this.mapBound - 12, this.playerPos.z + Math.sin(a) * (12 + Math.random() * 10)));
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
    const bound = this.mapBound - 10;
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
    const phaseSpecs = getBlueZonePhaseSpecs(this.mapBound, dailyFactor);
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
          const nextCenter = pickNextSafeZoneCenter({
            curX: this.blueCenterX,
            curZ: this.blueCenterZ,
            curR: this.blueRadius,
            nextR: nextSpec.nextR,
            mapBound: this.mapBound,
            phase: this.blueZonePhase,
          });
          this.safeCenterX = nextCenter.x;
          this.safeCenterZ = nextCenter.z;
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
    if (!this.isPlaying || this.isLevelCleared) {
      this.idleHoverTime += dt * 2.5;
      if (this.playerGroup) {
        this.playerGroup.position.set(
          this.playerPos.x,
          this.playerPos.y + Math.sin(this.idleHoverTime) * 0.12,
          this.playerPos.z
        );
      }
      return;
    }
    if (this.throwCooldown > 0) this.throwCooldown = Math.max(0, this.throwCooldown - dt);
    if (this.bombCooldown > 0) this.bombCooldown = Math.max(0, this.bombCooldown - dt);
    if (this.bombVisibleTimer > 0) this.bombVisibleTimer = Math.max(0, this.bombVisibleTimer - dt);

    if (this.rocketDisabledTimer > 0) {
      this.rocketDisabledTimer = Math.max(0, this.rocketDisabledTimer - dt);
      if (this.rocketDisabledTimer === 0) {
        this.rocketUses = 0;
        this.onToast?.('🚀 Rocket Chappal phir se READY hai!');
      }
    }
    if (this.tripleDisabledTimer > 0) {
      this.tripleDisabledTimer = Math.max(0, this.tripleDisabledTimer - dt);
      if (this.tripleDisabledTimer === 0) {
        this.tripleUses = 0;
        this.onToast?.('🔥 Triple Chappal phir se READY hai!');
      }
    }

    if (this.isPlaying && !this.isLevelCleared) {
      const elapsedMatch = 300 - this.stats.matchTimeLeft;
      if (
        this.bombScheduleIdx < this.bombScheduleElapsed.length &&
        elapsedMatch >= this.bombScheduleElapsed[this.bombScheduleIdx]
      ) {
        this.bombScheduleIdx++;
        this.bombVisibleTimer = 5.0;
        this.bombCooldown = 0;
        this.onToast?.('💣 BOMB BUTTON AAYA! Sirf 5 sec ke liye active!', true);
      }
    }

    if (this.rapidFireCd > 0) this.rapidFireCd = Math.max(0, this.rapidFireCd - dt);
    if (this.megaTimer > 0) this.megaTimer = Math.max(0, this.megaTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.stormTimer > 0) this.stormTimer = Math.max(0, this.stormTimer - dt);
    if (this.rapidTimer > 0) this.rapidTimer = Math.max(0, this.rapidTimer - dt);
    if (this.feverTimer > 0) this.feverTimer = Math.max(0, this.feverTimer - dt);
    if (this.speedBoostTimer > 0) this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    if (this.obstacleHitCooldown > 0) this.obstacleHitCooldown = Math.max(0, this.obstacleHitCooldown - dt);
    if (this.vehicleBumpCooldown > 0) this.vehicleBumpCooldown = Math.max(0, this.vehicleBumpCooldown - dt);
    if (this.spawnGraceTimer > 0) this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - dt);
    if (this.dizzyStarsGroup && this.dizzyStarsGroup.visible) {
      this.dizzyStarsGroup.rotation.y += dt * 4.2;
      this.dizzyStarsGroup.position.y = 2.35 + Math.sin(performance.now() * 0.008) * 0.14;
    }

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
        this.stormShootTimer = 0.85;
        const baseRot = Date.now() * 0.004;
        for (let s = 0; s < 4; s++) {
          const ang = baseRot + (s / 4) * Math.PI * 2;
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
      this.fallLaughTimer -= dt;
      if (this.fallImpactTimer > 0) {
        this.fallImpactTimer = Math.max(0, this.fallImpactTimer - dt);
        if (this.fallImpactTimer === 0) this.fallPhase = 'dizzy';
      }

      let closeAttackers = 0;
      this.npcs.forEach((n) => {
        if (n.isAngry && Math.hypot(n.x - this.playerPos.x, n.z - this.playerPos.z) < 9.5) closeAttackers++;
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

      if (this.fallLaughTimer <= 0) {
        this.fallLaughTimer = 3.2 + Math.random() * 1.8;
        soundManager.playCartoonCrowdLaugh();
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

      // Comic pancake squash-and-stretch landing -> dizzy rocking!
      const nowMs = Date.now();
      if (this.fallPhase === 'splat') {
        const sp = Math.sin((this.fallImpactTimer / 0.42) * Math.PI);
        this.playerGroup.scale.set(1 + sp * 0.42, 1 - sp * 0.55, 1 + sp * 0.42);
      } else {
        const wobble = Math.sin(nowMs * 0.015) * 0.06;
        this.playerGroup.scale.set(1 + wobble, 1 - wobble, 1 + wobble);
      }
      this.playerGroup.position.set(
        this.playerPos.x + (Math.random() - 0.5) * 0.25,
        this.playerPos.y + Math.abs(Math.sin(nowMs * 0.018)) * 0.14,
        this.playerPos.z + (Math.random() - 0.5) * 0.25
      );
      this.playerGroup.rotation.z = Math.sin(nowMs * 0.022) * 0.36;
      this.playerGroup.rotation.x = 0.22 + Math.cos(nowMs * 0.014) * 0.12;
      return;
    }

    // Springy stretch recovery animation back to normal flight scale
    if (this.recoverBounceTimer > 0) {
      this.recoverBounceTimer = Math.max(0, this.recoverBounceTimer - dt);
      const rp = this.recoverBounceTimer / 0.65;
      this.playerGroup.scale.set(1 - rp * 0.14, 1 + rp * 0.26, 1 - rp * 0.14);
      if (this.recoverBounceTimer === 0) {
        this.fallPhase = 'none';
        this.playerGroup.scale.set(1, 1, 1);
      }
    } else {
      this.playerGroup.scale.set(
        THREE.MathUtils.damp(this.playerGroup.scale.x, 1, 8, dt),
        THREE.MathUtils.damp(this.playerGroup.scale.y, 1, 8, dt),
        THREE.MathUtils.damp(this.playerGroup.scale.z, 1, 8, dt)
      );
    }

    if (this.isPlaying && !this.isLevelCleared && !this.isSurpriseTumbling) {
      this.surpriseCrashTimer -= dt;
      if (this.surpriseCrashTimer <= 0) {
        this.surpriseCrashTimer = 26 + Math.random() * 16;
        this.triggerRandomSurpriseCrash();
      }
    }
    // Low-pass filter joystick input only while actively dragging (instant clean zero on release!)
    if (this.isJoystickActive) {
      this.smoothTouchMove.x = THREE.MathUtils.damp(this.smoothTouchMove.x, this.touchMove.x, 11.0, dt);
      this.smoothTouchMove.y = THREE.MathUtils.damp(this.smoothTouchMove.y, this.touchMove.y, 11.0, dt);
    } else {
      this.smoothTouchMove.x = 0;
      this.smoothTouchMove.y = 0;
    }

    let inputX = 0, inputZ = 0, hasInput = false, usingJoystick = false;
    const joyDist = Math.hypot(this.smoothTouchMove.x, this.smoothTouchMove.y);
    if (this.isJoystickActive && joyDist > 0.025) {
      inputX = this.smoothTouchMove.x;
      inputZ = this.smoothTouchMove.y;
      hasInput = true;
      usingJoystick = true;
      this.wasKeyMoveActive = false;
    } else {
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) inputX -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) inputX += 1;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) inputZ -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) inputZ += 1;
      if (inputX !== 0 || inputZ !== 0) {
        const len = Math.hypot(inputX, inputZ);
        inputX /= len;
        inputZ /= len;
        hasInput = true;
        if (!this.wasKeyMoveActive) {
          this.keyRefYaw = this.cameraMode === 'top' ? 0 : this.getCameraForwardYaw();
          this.wasKeyMoveActive = true;
        }
      } else if (this.wasKeyMoveActive) {
        this.wasKeyMoveActive = false;
        this.targetHeading = this.playerRot.y;
        this.keyRefYaw = this.playerRot.y;
      }
    }

    // Heading-aligned camera-relative steering (Top view stays world-space XZ!)
    let moveX = inputX;
    let moveZ = inputZ;
    if (hasInput && this.cameraMode !== 'top') {
      const refYawKey = usingJoystick ? 'drag' : 'key';
      const camYaw = this.getCameraForwardYaw();
      // Smoothly follow camera yaw while moving forward or turning; freeze on pure backward pull to avoid spin loops
      const isPureBackward = inputZ > 0.55 && Math.abs(inputX) < 0.45;
      if (refYawKey === 'drag') {
        if (!isPureBackward) {
          let diff = camYaw - this.dragRefYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.dragRefYaw += diff * Math.min(1, dt * 3.8);
        }
        const s = Math.sin(this.dragRefYaw);
        const c = Math.cos(this.dragRefYaw);
        moveX = c * inputX - s * (-inputZ);
        moveZ = -s * inputX - c * (-inputZ);
      } else {
        if (!isPureBackward) {
          let diff = camYaw - this.keyRefYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.keyRefYaw += diff * Math.min(1, dt * 4.2);
        }
        const s = Math.sin(this.keyRefYaw);
        const c = Math.cos(this.keyRefYaw);
        moveX = c * inputX - s * (-inputZ);
        moveZ = -s * inputX - c * (-inputZ);
      }
    }

    // Stable flight & damped turning
    const damping = this.isSlipperyFlood ? 1.8 : usingJoystick ? 4.4 : 5.4;
    const boostMult =
      (this.isBoosting ? 1.18 : 1.0) *
      (this.speedBoostTimer > 0 ? 1.22 : 1.0) *
      (this.rapidTimer > 0 ? 1.15 : 1.0);
    const inputSpeedMult = usingJoystick ? 0.8 : 1.0;
    const maxSpd = this.playerSpeed * boostMult * inputSpeedMult;

    if (hasInput && !this.isSurpriseTumbling) {
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, moveX * maxSpd + this.windVec.x, damping, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, moveZ * maxSpd + this.windVec.y, damping, dt);
      this.targetHeading = Math.atan2(-moveX, -moveZ);
      this.playerRot.z = THREE.MathUtils.damp(this.playerRot.z, -inputX * 0.23, 5.3, dt);
      this.playerRot.x = THREE.MathUtils.damp(this.playerRot.x, inputZ * 0.17, 5.3, dt);
    } else if (!this.isSurpriseTumbling) {
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, this.windVec.x * 0.55, damping * 0.85, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, this.windVec.y * 0.55, damping * 0.85, dt);
      this.playerRot.z = THREE.MathUtils.damp(this.playerRot.z, 0, 6.5, dt);
      this.playerRot.x = THREE.MathUtils.damp(this.playerRot.x, 0, 6.5, dt);
      this.idleHoverTime += dt * 3;
    }

    // Gentle, stable shortest-angle turn toward heading (prevents wild spinning on joystick!)
    let yawDiff = this.targetHeading - this.playerRot.y;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const turnGain = usingJoystick ? 4.5 + Math.min(1, joyDist) * 1.6 : 7.0;
    this.playerRot.y += yawDiff * Math.min(1, dt * turnGain);
    this.currentHeadingDeg = (((-this.playerRot.y * 180) / Math.PI) % 360 + 360) % 360;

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

    // Swept CCD movement against ALL solid buildings, walls, poles, stalls, trees, rides, clouds & birds!
    const prevPx = this.playerPos.x;
    const prevPz = this.playerPos.z;
    const nextPx = prevPx + this.playerVel.x * dt;
    const nextPz = prevPz + this.playerVel.z * dt;
    const sweepHit = this.collisionWorld.resolveSweptMove(
      prevPx,
      prevPz,
      nextPx,
      nextPz,
      this.playerPos.y,
      1.15,
      0.95,
      MASK_PLAYER_SOLID,
      true,
      this._sweepOut
    );
    this.playerPos.x = this._sweepOut.x;
    this.playerPos.z = this._sweepOut.z;
    this.playerPos.y += this.playerVel.y * dt;

    if (sweepHit.hit && sweepHit.collider) {
      const obs = sweepHit.collider;
      // Smooth wall-sliding: strip inward velocity component so player never gets stuck inside walls!
      const vn = this.playerVel.x * sweepHit.nx + this.playerVel.z * sweepHit.nz;
      if (vn < 0) {
        this.playerVel.x -= vn * sweepHit.nx * 1.35;
        this.playerVel.z -= vn * sweepHit.nz * 1.35;
      }
      if (obs.kind === 'tree') {
        this.impulseNearbyTrees(
          this.playerPos.x,
          this.playerPos.z,
          obs.radiusXZ + 2.8,
          -sweepHit.nx,
          -sweepHit.nz,
          Math.min(1.6, 0.55 + Math.abs(vn) * 0.08),
          true
        );
      }

      if (
        this.isPlaying &&
        !this.isLevelCleared &&
        !this.isSurpriseTumbling &&
        this.obstacleHitCooldown <= 0 &&
        this.spawnGraceTimer <= 0
      ) {
        this.obstacleHitCooldown = 1.65;
        this.playerPos.x += sweepHit.nx * 0.65;
        this.playerPos.z += sweepHit.nz * 0.65;
        this.playerVel.x = sweepHit.nx * 14.5;
        this.playerVel.z = sweepHit.nz * 14.5;
        this.shakeIntensity = 0.52;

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
              : obs.kind === 'pole'
                ? '🚧 KHAMBE SE TAKKAR! -25 HP! Samosa khao!'
                : obs.kind === 'stall'
                  ? '🏪 DUKAAN SE TAKKAR! -25 HP! Samosa khao!'
                  : obs.kind === 'cloud'
                    ? '☁️ BADAL SE TAKKAR! -25 HP! Samosa khao!'
                    : obs.kind === 'bird'
                      ? '🦅 BIRD SE TAKKAR! -25 HP! Samosa khao!'
                      : '🏠 GHAR SE TAKKAR! -25 HP! Samosa khao!';
          this.addFloatingText('💥 -25 HP!', this.playerPos.x, this.playerPos.y + 1.8, this.playerPos.z, '#ff3b30');
          this.onToast?.(msg, true);
          this.onStatsChange?.({ ...this.stats });
          if (this.playerHealth <= 0) {
            this.triggerGameOver();
            return;
          }
        }
      }
    }

    // Low-altitude Player vs Moving Vehicles & NPCs (bouncy comic deflection, never clip through!)
    if (this.isPlaying && !this.isLevelCleared && this.playerPos.y < 3.6) {
      for (let i = 0; i < this.npcs.length; i++) {
        const n = this.npcs[i];
        const isVeh = isVehicleType(n.type);
        const spec = getVehicleColliderSpec(n.type);
        if (this.playerPos.y > spec.height + 0.9) continue;
        if (Math.abs(n.x - this.playerPos.x) > 6.5 || Math.abs(n.z - this.playerPos.z) > 6.5) continue;
        if (
          testVehicleVsActor(
            n.x,
            n.z,
            n.rotY,
            spec.radius,
            spec.halfLen,
            this.playerPos.x,
            this.playerPos.z,
            0.95,
            this._vehHitOut
          )
        ) {
          this.playerPos.x += this._vehHitOut.nx * (this._vehHitOut.depth + 0.08);
          this.playerPos.z += this._vehHitOut.nz * (this._vehHitOut.depth + 0.08);
          if (isVeh && this.vehicleBumpCooldown <= 0) {
            this.vehicleBumpCooldown = 0.7;
            this.playerVel.x = this._vehHitOut.nx * 10;
            this.playerVel.z = this._vehHitOut.nz * 10;
            this.playerVel.y = Math.max(this.playerVel.y, 4.2);
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
            soundManager.playMemeSound('bonk', { cooldownMs: 800 });
            this.spawnSparks(this.playerPos.x, this.playerPos.y + 0.4, this.playerPos.z, '#facc15', 8);
            this.addFloatingText('BOING!', this.playerPos.x, this.playerPos.y + 1.5, this.playerPos.z, '#facc15');
          } else if (!isVeh && (n.vy ?? 0) <= 0.05) {
            n.x -= this._vehHitOut.nx * this._vehHitOut.depth * 0.55;
            n.z -= this._vehHitOut.nz * this._vehHitOut.depth * 0.55;
          }
        }
      }
    }

    const playBound = this.mapBound - 4;
    if (Math.abs(this.playerPos.x) > playBound) {
      this.playerPos.x = Math.sign(this.playerPos.x) * playBound;
      this.playerVel.x *= -0.45;
    }
    if (Math.abs(this.playerPos.z) > playBound) {
      this.playerPos.z = Math.sign(this.playerPos.z) * playBound;
      this.playerVel.z *= -0.45;
    }

    if (this.waterWakeTimer > 0) this.waterWakeTimer -= dt;
    const playerWater = this.sampleWorldWaterAt(this.playerPos.x, this.playerPos.z);
    const pHorizSpd = Math.hypot(this.playerVel.x, this.playerVel.z);

    // Continuous interactive wake ripples & trailing droplet spray when skimming low over Gaon pond/stream/paddy
    if (
      playerWater &&
      playerWater.kind !== 'rain' &&
      this.playerPos.y <= playerWater.surfaceY + 2.35 &&
      pHorizSpd > 3.2 &&
      this.waterWakeTimer <= 0
    ) {
      this.waterWakeTimer = 0.13;
      const altFade = Math.max(0.38, 1.0 - Math.max(0, this.playerPos.y - playerWater.surfaceY - 0.85) * 0.35);
      const wakeInt = Math.min(1.15, (0.48 + pHorizSpd * 0.03) * altFade);
      this.spawnWaterSplash(
        this.playerPos.x,
        playerWater.surfaceY,
        this.playerPos.z,
        wakeInt,
        playerWater.flowX,
        playerWater.flowZ,
        pHorizSpd > 8.5
      );
    }

    if (this.playerPos.y <= 1.2) {
      this.playerPos.y = 1.0;
      this.playerVel.y = 0;
      if (this.isSurpriseTumbling) {
        this.isSurpriseTumbling = false;
        if (playerWater) {
          this.spawnWaterSplash(this.playerPos.x, playerWater.surfaceY, this.playerPos.z, 1.65, playerWater.flowX, playerWater.flowZ, true);
        } else {
          soundManager.playMudSplash();
        }
        this.spawnSparks(this.playerPos.x, 0.8, this.playerPos.z, '#ff0055', 22);
        this.spawnSparks(this.playerPos.x, 0.5, this.playerPos.z, this.mode === 'rainy' || playerWater ? '#bae6fd' : '#d6b48c', 12);
        this.spawnShockwaveRing(this.playerPos.x, 0.25, this.playerPos.z, this.mode === 'rainy' || playerWater ? '#7dd3fc' : '#f59e0b', 5.2, 0.45);
        this.triggerMobBeatdown();
      } else if (playerWater && playerWater.kind !== 'rain') {
        if (this.waterWakeTimer <= 0) {
          this.waterWakeTimer = 0.16;
          this.spawnWaterSplash(this.playerPos.x, playerWater.surfaceY, this.playerPos.z, 1.15, playerWater.flowX, playerWater.flowZ, true);
        }
      } else if (this.mode === 'rainy') {
        soundManager.playMudSplash();
        this.spawnWaterSplash(this.playerPos.x, 0.08, this.playerPos.z, 0.72, 0.25, 0.18, false);
        this.onMudSplatter?.();
      } else if (Math.abs(this.playerVel.x) + Math.abs(this.playerVel.z) > 6 && Math.random() < 0.25) {
        this.spawnSparks(this.playerPos.x, 0.4, this.playerPos.z, '#d6b48c', 2);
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
    this.fallPhase = 'falling';
    this.shakeIntensity = 0.4;
    soundManager.playCartoonFallWhistle();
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
      const bound = this.mapBound - 14;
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
  private sampleWorldWaterAt(x: number, z: number): VillageWaterSample | null {
    if (this.mode === 'village' || this.mode === 'rainy') {
      return sampleVillageWaterAt(x, z, this.mode === 'rainy');
    }
    return null;
  }

  private updateNPCs(dt: number) {
    const npcBound = this.mapBound - 5;

    // Fast zero-GC spatial cell hashing for crowd separation physics
    const cellMap = this.npcSpatialCells;
    let bucketIdx = 0;
    cellMap.forEach((b) => { b.length = 0; });
    cellMap.clear();
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const gx = Math.floor(n.x / 3.2);
      const gz = Math.floor(n.z / 3.2);
      const key = ((gx + 256) << 10) | (gz + 256);
      let bucket = cellMap.get(key);
      if (bucket) {
        if (bucket.length < 4) bucket.push(i);
      } else {
        bucket = this.npcSpatialBuckets[bucketIdx];
        if (!bucket) {
          bucket = [];
          this.npcSpatialBuckets[bucketIdx] = bucket;
        }
        bucketIdx++;
        bucket.push(i);
        cellMap.set(key, bucket);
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

      const isVeh = isVehicleType(npc.type);
      const isHeavyVeh = npc.type === 'bus' || npc.type === 'truck' || npc.type === 'tractor' || npc.type === 'bailgadi';

      const isRoadBoundVeh = isVeh && npc.type !== 'bailgadi' && npc.type !== 'tanga';

      if (this.isBeaten && npc.isAngry) {
        const slotAngle = npc.attackAngleOffset ?? i * 0.7;
        const r = isHeavyVeh ? 7.2 : isVeh ? 5.6 : 2.3 + (i % 4) * 0.75;
        const tx = this.playerPos.x + Math.cos(slotAngle) * r;
        const tz = this.playerPos.z + Math.sin(slotAngle) * r;
        const dx = tx - npc.x;
        const dz = tz - npc.z;
        const dist = Math.hypot(dx, dz);
        npc.targetRotY = Math.atan2(this.playerPos.x - npc.x, this.playerPos.z - npc.z);

        if (dist > 0.7) {
          const spd = isVeh ? Math.max(8, npc.speed * 1.2) : npc.type === 'tommy' ? 13 : 11;
          npc.vx = (dx / dist) * spd;
          npc.vz = (dz / dist) * spd;
        } else {
          npc.vx *= 0.85;
          npc.vz *= 0.85;
          if ((npc.vy ?? 0) <= 0.1) npc.y = Math.abs(Math.sin(npc.walkCycle * 1.4)) * 0.52;
        }
      } else if (npc.isAngry && !isRoadBoundVeh) {
        const dx = this.playerPos.x - npc.x;
        const dz = this.playerPos.z - npc.z;
        const ang = Math.atan2(dx, dz);
        npc.targetRotY = ang;
        npc.vx += (Math.sin(ang) * (npc.speed * 1.75) - npc.vx) * 4.5 * dt;
        npc.vz += (Math.cos(ang) * (npc.speed * 1.75) - npc.vz) * 4.5 * dt;
      } else if (isVeh) {
        const traffic = this.vehicleTraffic.get(npc.id);
        if (traffic) {
          const pts = traffic.points;
          const nPts = pts.length;
          const pA = pts[traffic.segIdx];
          const nextIdx = (traffic.segIdx + (traffic.dir === 1 ? 1 : nPts - 1)) % nPts;
          const pB = pts[nextIdx];
          const segDx = pB.x - pA.x;
          const segDz = pB.z - pA.z;
          const segLen = Math.hypot(segDx, segDz) || 1;
          const tx = segDx / segLen;
          const tz = segDz / segLen;
          // Indian Left-Hand Traffic lane offset (left vector relative to forward tangent)
          const leftX = tz;
          const leftZ = -tx;
          const lanePtX = pA.x + segDx * traffic.t + leftX * traffic.laneOffset;
          const lanePtZ = pA.z + segDz * traffic.t + leftZ * traffic.laneOffset;

          const toWayX = lanePtX - npc.x;
          const toWayZ = lanePtZ - npc.z;
          const toWayDist = Math.hypot(toWayX, toWayZ);

          let speedMult = npc.isAngry ? 1.45 : 1.0;
          const groundFloorY = isVeh && this.mode === 'rainy' ? 0.14 : 0;
          if (this.mode === 'rainy') {
            for (let ph = 0; ph < this.potholeSpots.length; ph++) {
              const hole = this.potholeSpots[ph];
              if (Math.hypot(npc.x - hole.x, npc.z - hole.z) < hole.r + 1.2) {
                speedMult = Math.min(speedMult, 0.52);
                if (npc.y <= groundFloorY + 0.02 && Math.random() < 0.08) npc.vy = 1.6;
                break;
              }
            }
          }
          // Traffic rule: yield/stop cleanly if ANY vehicle is ahead in our path (wider forward cone prevents side-clipping!)
          const fwdX = Math.sin(npc.rotY);
          const fwdZ = Math.cos(npc.rotY);
          const myColR =
            npc.type === 'bus' || npc.type === 'truck' ? 3.2 :
            npc.type === 'tractor' || npc.type === 'bailgadi' ? 2.4 :
            npc.type === 'car' || npc.type === 'tanga' ? 2.2 : 1.7;
          for (let ov = 0; ov < this.vehicleNpcs.length; ov++) {
            const other = this.vehicleNpcs[ov];
            if (other.id === npc.id) continue;
            const odx = other.x - npc.x;
            const odz = other.z - npc.z;
            const odistSq = odx * odx + odz * odz;
            const otherR =
              other.type === 'bus' || other.type === 'truck' ? 3.2 :
              other.type === 'tractor' || other.type === 'bailgadi' ? 2.4 :
              other.type === 'car' || other.type === 'tanga' ? 2.2 : 1.7;
            const brakeDist = myColR + otherR + 4.8;
            if (odistSq > 0.2 && odistSq < brakeDist * brakeDist) {
              const odist = Math.sqrt(odistSq);
              const dot = (odx * fwdX + odz * fwdZ) / odist;
              if (dot > 0.62) {
                if (odist < myColR + otherR + 1.4) {
                  speedMult = 0.0; // Full stop behind blocked vehicle!
                } else {
                  speedMult = Math.min(speedMult, 0.22);
                }
                break;
              }
            }
          }

          if (toWayDist < 7.0) {
            traffic.t += ((npc.speed * speedMult) / segLen) * dt;
            while (traffic.t >= 1) {
              traffic.t -= 1;
              traffic.segIdx = (traffic.segIdx + (traffic.dir === 1 ? 1 : nPts - 1)) % nPts;
            }
          }

          const aimX = (toWayDist > 7.0 ? lanePtX : lanePtX + tx * 4.0) - npc.x;
          const aimZ = (toWayDist > 7.0 ? lanePtZ : lanePtZ + tz * 4.0) - npc.z;
          npc.targetRotY = Math.atan2(aimX, aimZ);
          const desiredSpd = npc.speed * speedMult;
          npc.vx += (Math.sin(npc.targetRotY) * desiredSpd - npc.vx) * 5.0 * dt;
          npc.vz += (Math.cos(npc.targetRotY) * desiredSpd - npc.vz) * 5.0 * dt;
        } else {
          // Rural off-road bailgadi & tanga wander gently over open village meadows (never inside crops/lake!)
          if (Math.random() < 0.014) npc.targetRotY += (Math.random() - 0.5) * 1.4;
          if (this.mode === 'village' || this.mode === 'rainy') {
            for (const cf of VILLAGE_CROP_FIELDS) {
              if (Math.abs(npc.x - cf.x) < cf.w * 0.5 + 4.5 && Math.abs(npc.z - cf.z) < cf.d * 0.5 + 4.5) {
                npc.targetRotY = Math.atan2(npc.x - cf.x, npc.z - cf.z);
              }
            }
            for (const pf of VILLAGE_PLOWED_FIELDS) {
              if (Math.abs(npc.x - pf.x) < pf.w * 0.5 + 4.5 && Math.abs(npc.z - pf.z) < pf.d * 0.5 + 4.5) {
                npc.targetRotY = Math.atan2(npc.x - pf.x, npc.z - pf.z);
              }
            }
            const ldx = npc.x - VILLAGE_LAKE.x;
            const ldz = npc.z - VILLAGE_LAKE.z;
            if (Math.hypot(ldx / (VILLAGE_LAKE.rx + 5), ldz / (VILLAGE_LAKE.rz + 5)) < 1.0) {
              npc.targetRotY = Math.atan2(ldx, ldz);
            }
          }
          npc.vx += (Math.sin(npc.targetRotY) * npc.speed * 0.8 - npc.vx) * 2.8 * dt;
          npc.vz += (Math.cos(npc.targetRotY) * npc.speed * 0.8 - npc.vz) * 2.8 * dt;
        }
      } else {
        if (Math.random() < 0.012) npc.targetRotY = Math.random() * Math.PI * 2;
        let moveSpd = npc.speed * 0.7;

        // Rainy Map mud patch interaction, puddle avoidance & wind-gust umbrella humor
        if (this.rainyAtm && npc.instIndex !== undefined) {
          const rIdx = npc.instIndex;
          const patches = this.rainyAtm.mudPatches;
          let inMud = false;
          for (let mp = 0; mp < patches.length; mp++) {
            const patch = patches[mp];
            const mdx = npc.x - patch.x;
            const mdz = npc.z - patch.z;
            const md = Math.hypot(mdx, mdz);
            if (md < patch.r) {
              inMud = true;
              moveSpd *= 0.52; // Temporary mud slowdown!
              if (this.rainyAtm.mudReactCooldown[rIdx] <= 0 && Math.random() < 0.04) {
                this.rainyAtm.mudReactCooldown[rIdx] = 5.5 + Math.random() * 4;
                if (patch.hasPuddle && npc.y <= 0.02) npc.vy = 3.2; // Funny puddle hop!
                if (!npc.dialogue) {
                  npc.dialogue = RAINY_MUD_DIALOGUES[(rIdx + mp) % RAINY_MUD_DIALOGUES.length];
                  npc.dialogueTimer = 2.0;
                }
              }
              break;
            } else if (this.rainyAtm.isCarefulNpc[rIdx] && md < patch.r + 2.4) {
              // Careful NPCs gently steer around muddy patches
              npc.targetRotY = Math.atan2(mdx, mdz);
            }
          }
          if (
            !inMud &&
            this.rainyAtm.hasUmbrella[rIdx] &&
            this.rainyAtm.gustStrength > 0.72 &&
            this.rainyAtm.umbrellaInvertTimers[rIdx] <= 0 &&
            Math.random() < 0.0045
          ) {
            this.rainyAtm.umbrellaInvertTimers[rIdx] = 2.4 + Math.random() * 1.4;
            if (!npc.dialogue) {
              npc.dialogue = RAINY_WIND_DIALOGUES[rIdx % RAINY_WIND_DIALOGUES.length];
              npc.dialogueTimer = 2.2;
            }
          }
        }

        npc.vx += (Math.sin(npc.targetRotY) * moveSpd - npc.vx) * 2.5 * dt;
        npc.vz += (Math.cos(npc.targetRotY) * moveSpd - npc.vz) * 2.5 * dt;
      }

      // Vertical knockback hop physics with gravity
      const minY = isVeh && this.mode === 'rainy' ? 0.14 : 0;
      if ((npc.vy ?? 0) !== 0 || npc.y > minY + 0.01) {
        npc.vy = (npc.vy ?? 0) - 22 * dt;
        npc.y += npc.vy * dt;
        if (npc.y <= minY) {
          npc.y = minY;
          npc.vy = 0;
        }
      }

      // Crowd separation physics from local spatial cell
      const gx = Math.floor(npc.x / 3.2);
      const gz = Math.floor(npc.z / 3.2);
      const bucket = cellMap.get(((gx + 256) << 10) | (gz + 256));
      if (bucket && bucket.length > 1) {
        const minSep =
          npc.type === 'bus' || npc.type === 'truck'
            ? 4.4
            : npc.type === 'tractor' || npc.type === 'bailgadi'
            ? 3.6
            : npc.type === 'car' || npc.type === 'tanga'
            ? 3.0
            : npc.type === 'auto'
            ? 2.6
            : isVeh
            ? 2.0
            : 1.35;
        for (let b = 0; b < bucket.length; b++) {
          const j = bucket[b];
          if (j === i) continue;
          const other = this.npcs[j];
          if (isVeh && !isVehicleType(other.type)) continue;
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

      if (npc.dodgeCooldown && npc.dodgeCooldown > 0) npc.dodgeCooldown -= dt;

      // Smooth heading interpolation + gentle lean/bank tilt while turning
      let diff = npc.targetRotY - npc.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      npc.rotY += diff * Math.min(1, dt * 6.5);
      npc.bankTilt = THREE.MathUtils.damp(npc.bankTilt ?? 0, Math.max(-0.14, Math.min(0.14, diff * 0.12)), 8, dt);

      // Swept CCD collision resolution against solid buildings, walls, trees, poles, stalls, rides & lake banks!
      // Stride collision queries for distant non-angry pedestrians far off-camera to keep mobile FPS smooth.
      const prevNpcX = npc.x;
      const prevNpcZ = npc.z;
      const distPlayerSq = (prevNpcX - this.playerPos.x) * (prevNpcX - this.playerPos.x) + (prevNpcZ - this.playerPos.z) * (prevNpcZ - this.playerPos.z);
      const skipFarCollision = !isVeh && !npc.isAngry && distPlayerSq > 5625 && ((i + this.frameCounter) & 1) !== 0;
      const vehSpec = getVehicleColliderSpec(npc.type);
      const actorMask = isVeh ? MASK_VEHICLE_SOLID : MASK_NPC_SOLID;
      const actorRad = isVeh ? vehSpec.radius : 0.62;
      if (skipFarCollision) {
        npc.x = prevNpcX + npc.vx * dt;
        npc.z = prevNpcZ + npc.vz * dt;
      } else {
        const npcHit = this.collisionWorld.resolveSweptMove(
          prevNpcX,
          prevNpcZ,
          prevNpcX + npc.vx * dt,
          prevNpcZ + npc.vz * dt,
          npc.y + 1.0,
          actorRad,
          0.85,
          actorMask,
          false,
          this._sweepOut
        );
        npc.x = this._sweepOut.x;
        npc.z = this._sweepOut.z;

        if (npcHit.hit) {
          const vn = npc.vx * npcHit.nx + npc.vz * npcHit.nz;
          if (vn < 0) {
            // Stop vehicles cleanly against house walls (zero wall bounce-clipping!)
            const factor = isVeh ? 1.02 : 1.1;
            npc.vx -= vn * npcHit.nx * factor;
            npc.vz -= vn * npcHit.nz * factor;
          }
          if (!npc.isAngry) {
            if (!isRoadBoundVeh) {
              const sign = i % 2 === 0 ? 1 : -1;
              npc.targetRotY = Math.atan2(npcHit.nz * sign + npcHit.nx * 0.45, -npcHit.nx * sign + npcHit.nz * 0.45);
            }
          }
        }
      }

      // Real SOLID Vehicle-to-Vehicle Collision (pairwise across cached vehicleNpcs — zero cross-cell ghosting!)
      if (isVeh) {
        const myRad =
          npc.type === 'bus' || npc.type === 'truck' ? 3.1 :
          npc.type === 'tractor' || npc.type === 'bailgadi' ? 2.35 :
          npc.type === 'car' || npc.type === 'tanga' ? 2.15 :
          npc.type === 'auto' ? 1.75 : 1.2;
        for (let ov = 0; ov < this.vehicleNpcs.length; ov++) {
          const other = this.vehicleNpcs[ov];
          if (other.id === npc.id) continue;
          const oRad =
            other.type === 'bus' || other.type === 'truck' ? 3.1 :
            other.type === 'tractor' || other.type === 'bailgadi' ? 2.35 :
            other.type === 'car' || other.type === 'tanga' ? 2.15 :
            other.type === 'auto' ? 1.75 : 1.2;
          const cdx = npc.x - other.x;
          const cdz = npc.z - other.z;
          const minDist = myRad + oRad;
          const cDistSq = cdx * cdx + cdz * cdz;
          if (cDistSq < minDist * minDist) {
            const cDist = Math.sqrt(Math.max(0.0001, cDistSq));
            const nx = cdx / cDist;
            const nz = cdz / cDist;
            const overlap = minDist - cDist;
            // Positional push-apart (stops ghosting 100%)
            const sep = overlap * 0.52;
            npc.x += nx * sep;
            npc.z += nz * sep;
            other.x -= nx * sep;
            other.z -= nz * sep;
            // Cancel approaching relative velocity along collision normal
            const rvx = npc.vx - other.vx;
            const rvz = npc.vz - other.vz;
            const relVn = rvx * nx + rvz * nz;
            if (relVn < 0) {
              const imp = -relVn * 0.55;
              npc.vx += nx * imp;
              npc.vz += nz * imp;
              other.vx -= nx * imp;
              other.vz -= nz * imp;
            }
          }
        }

        // Re-clamp vehicle against buildings/walls/trees after any vehicle-to-vehicle push!
        const reHit = this.collisionWorld.resolveSweptMove(
          prevNpcX,
          prevNpcZ,
          npc.x,
          npc.z,
          npc.y + 1.0,
          actorRad,
          0.85,
          actorMask,
          false,
          this._sweepOut
        );
        npc.x = this._sweepOut.x;
        npc.z = this._sweepOut.z;
        if (reHit.hit) {
          const vn2 = npc.vx * reHit.nx + npc.vz * reHit.nz;
          if (vn2 < 0) {
            npc.vx -= vn2 * reHit.nx;
            npc.vz -= vn2 * reHit.nz;
          }
        }

        // Hard Gaon/Rainy road-corridor guard for road-bound heavy/motorized vehicles (never enter fields!)
        if (isRoadBoundVeh && (this.mode === 'village' || this.mode === 'rainy')) {
          const dRoadEdge = distanceToNearestVillageRoad(npc.x, npc.z);
          if (dRoadEdge > 0.6) {
            const onRoad = findNearestPointOnVillageRoad(npc.x, npc.z);
            const rdx = onRoad.x - npc.x;
            const rdz = onRoad.z - npc.z;
            const rLen = Math.hypot(rdx, rdz) || 1;
            const pull = Math.min(rLen, Math.max(0.25, dRoadEdge * 0.35 + dt * 6));
            npc.x += (rdx / rLen) * pull;
            npc.z += (rdz / rLen) * pull;
          }
        }
      }

      // Vehicle vs Nearby Pedestrians: gentle comic dodge hop & sideways bump (vehicles never ghost through NPCs!)
      if (isVeh && (Math.abs(npc.vx) + Math.abs(npc.vz) > 1.2) && bucket) {
        for (let b = 0; b < bucket.length; b++) {
          const j = bucket[b];
          if (j === i) continue;
          const ped = this.npcs[j];
          if (isVehicleType(ped.type)) continue;
          if (
            testVehicleVsActor(
              npc.x,
              npc.z,
              npc.rotY,
              vehSpec.radius,
              vehSpec.halfLen,
              ped.x,
              ped.z,
              0.62,
              this._vehHitOut
            )
          ) {
            ped.x += this._vehHitOut.nx * (this._vehHitOut.depth + 0.14);
            ped.z += this._vehHitOut.nz * (this._vehHitOut.depth + 0.14);
            if ((ped.dodgeCooldown ?? 0) <= 0) {
              ped.dodgeCooldown = 1.6;
              ped.vx = this._vehHitOut.nx * 5.2;
              ped.vz = this._vehHitOut.nz * 5.2;
              if (ped.y <= 0.05) ped.vy = 3.5;
              if (!ped.dialogue) {
                ped.dialogue = 'Arre dekh ke chala!';
                ped.dialogueTimer = 1.5;
              }
            }
          }
        }
      }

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

      // Track true displaced speed so stopped/blocked NPCs never march in place!
      const movedDist = Math.hypot(npc.x - prevNpcX, npc.z - prevNpcZ);
      const actualSpd = dt > 0.0001 ? movedDist / dt : 0;
      npc.actualSpeed = actualSpd;
      const isSurrounding = this.isBeaten && npc.isAngry;
      const cycleRate = isSurrounding ? 13 : npc.isAngry ? 9.5 : Math.min(6.5, actualSpd * 2.4);
      npc.walkCycle += dt * (isSurrounding ? cycleRate : actualSpd > 0.25 ? cycleRate : 0.8);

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
      const prevProjX = p.x;
      const prevProjY = p.y;
      const prevProjZ = p.z;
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

      // Swept CCD wall check so fast rockets/chappals cannot tunnel through solid buildings/walls!
      const wallHit = this.collisionWorld.sweepSegmentHit(
        prevProjX,
        prevProjY,
        prevProjZ,
        p.x,
        p.y,
        p.z,
        Math.max(0.28, p.radius * 0.5),
        MASK_PROJECTILE_SOLID
      );
      if (wallHit && wallHit.kind !== 'tree' && p.life > 0.08) {
        this.spawnSparks(p.x, Math.max(0.4, p.y), p.z, '#e2e8f0', 6);
        if (p.type === 'bomb') {
          this.explodeBomb(p.x, p.y, p.z);
          if (mesh) { this.scene.remove(mesh); this.projMeshes.delete(p.id); }
          this.projectiles.splice(i, 1);
          continue;
        }
        // Ricochet gently off walls on first bounce so chappals feel physical and juicy!
        if ((p.bounces ?? 0) < 1) {
          p.x = prevProjX;
          p.z = prevProjZ;
          p.vx *= -0.45;
          p.vz *= -0.45;
          p.bounces = (p.bounces ?? 0) + 1;
        } else {
          p.life = p.maxLife;
        }
      }

      if (mesh) {
        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.set(p.rotX, p.rotY, p.rotZ);
      }

      // Airborne slipper / rocket / bomb motion trails
      this.trailSpawnAccum += dt;
      if (this.trailSpawnAccum >= (p.type === 'rocket' ? 0.025 : 0.055)) {
        this.trailSpawnAccum = 0;
        const trailCol =
          p.type === 'rocket' ? '#fb923c' :
          p.type === 'bomb' ? '#ef4444' :
          p.type === 'triple' ? '#38bdf8' :
          '#fef08a';
        this.spawnTrailParticle(p.x, p.y, p.z, trailCol, p.type === 'rocket' ? 0.24 : 0.16);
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
          const bigVeh = npc.type === 'bus' || npc.type === 'truck' || npc.type === 'tractor' || npc.type === 'bailgadi';
          const midVeh = npc.type === 'car' || npc.type === 'tanga' || npc.type === 'auto';
          const hitR = bigVeh ? 3.0 : midVeh ? 2.3 : 1.9;
          const hitH = bigVeh ? 3.2 : 2.6;
          if (Math.hypot(p.x - npc.x, p.z - npc.z) < hitR + p.radius && Math.abs(p.y - (npc.y + 1.2)) < hitH) {
            hasHit = true;
            this.handleNpcHit(npc, p);
            break;
          }
        }
      }

      // Interactive Water Skimming & Splashdown physics (Gaon Pakka Talab, Nahar streams, Paddy, Naka & Puddles!)
      const projWater = !hasHit ? this.sampleWorldWaterAt(p.x, p.z) : null;
      if (projWater && p.y <= projWater.surfaceY + 0.18 && p.life > 0.04) {
        if (
          p.type !== 'bomb' &&
          p.type !== 'rocket' &&
          (p.bounces ?? 0) < 1 &&
          Math.hypot(p.vx, p.vz) > 7.2 &&
          Math.abs(p.vy) > 1.0
        ) {
          // Skim-skip across the pond or canal with outward concentric ripples & water spray!
          p.y = projWater.surfaceY + 0.2;
          p.vy = Math.max(3.2, Math.abs(p.vy) * 0.52);
          p.vx *= 0.78;
          p.vz *= 0.78;
          p.bounces = (p.bounces ?? 0) + 1;
          this.spawnWaterSplash(p.x, projWater.surfaceY, p.z, 0.9, projWater.flowX, projWater.flowZ, true);
          continue;
        }
      }

      // Ground bounce physics for Hawai / Triple chappals on dry land before coming to rest
      if (!hasHit && !projWater && p.y <= 0.16 && p.type !== 'bomb' && p.type !== 'rocket' && (p.bounces ?? 0) < 1 && Math.abs(p.vy) > 2.2) {
        p.y = 0.2;
        p.vy = Math.abs(p.vy) * 0.44;
        p.vx *= 0.65;
        p.vz *= 0.65;
        p.bounces = (p.bounces ?? 0) + 1;
        this.spawnSparks(p.x, 0.2, p.z, '#ffd166', 4);
        continue;
      }

      const hitWaterSurface = Boolean(projWater && p.y <= projWater.surfaceY + 0.14 && p.life > 0.04);
      if (hasHit || hitWaterSurface || p.y <= 0.1 || p.life >= p.maxLife) {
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
          if (projWater && p.y <= projWater.surfaceY + 1.2) {
            this.spawnWaterSplash(p.x, projWater.surfaceY, p.z, 1.75, projWater.flowX, projWater.flowZ, true);
          }
        } else if (!hitLpg) {
          if (hitWaterSurface && projWater) {
            const splashInt = p.type === 'rocket' ? 1.45 : 1.15;
            this.spawnWaterSplash(p.x, projWater.surfaceY, p.z, splashInt, projWater.flowX, projWater.flowZ, true);
            if (projWater.kind === 'talab' || projWater.kind === 'canal') {
              this.addFloatingText('💦 SPLASH!', p.x, projWater.surfaceY + 1.2, p.z, '#7dd3fc');
            }
          } else {
            this.spawnSparks(p.x, Math.max(0.2, p.y), p.z, p.type === 'rocket' ? '#f97316' : '#60a5fa', 6);
          }
          if (p.type === 'rocket') {
            this.impulseNearbyTrees(p.x, p.z, 11.5, 0, 0, 1.35, true);
          } else {
            this.impulseNearbyTrees(p.x, p.z, 4.8, p.vx, p.vz, 0.45, false);
          }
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
    this.spawnShockwaveRing(cyl.x, 0.4, cyl.z, '#f97316', 14.5, 0.58);
    this.impulseNearbyTrees(cyl.x, cyl.z, 22, 0, 0, 2.2, true);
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
    if (this.stats.hits % 3 === 0 && this.stats.wastedChappals > 0) {
      this.stats.wastedChappals--;
    }
    this.stats.combo++;
    this.stats.comboTimer = 4.0;
    this.stats.comboMultiplier = Math.min(8, 1 + Math.floor(this.stats.combo / 2));

    const feverMult = this.feverTimer > 0 ? 2 : 1;
    const earned = this.awardScore(npc.scoreValue * this.stats.comboMultiplier * feverMult);

    soundManager.playHit(this.stats.combo);
    this.shakeIntensity = Math.max(this.shakeIntensity, npc.isVip ? 0.35 : 0.14);

    if (npc.type === 'auto') {
      soundManager.playHorn();
      this.onToast?.('🛺 AUTO HORN BAJA DIYA!', false);
    } else if (npc.type === 'bus') {
      soundManager.playHorn();
      this.onToast?.(`🚌 CITY BUS PE CHAPPAL! +${earned}`, false);
    } else if (npc.type === 'truck') {
      soundManager.playHorn();
      this.onToast?.(`🚛 HORN OK PLEASE! TRUCK HIT +${earned}`, false);
    } else if (npc.type === 'car') {
      soundManager.playHorn();
      this.onToast?.(`🚗 CITY CAR ALARM! +${earned}`, false);
    } else if (npc.type === 'bike') {
      soundManager.playHorn();
      this.onToast?.(`🏍️ BIKE WALA BHAGA! +${earned}`, false);
    } else if (npc.type === 'tractor') {
      soundManager.playHorn();
      this.onToast?.(`🚜 GAON TRACTOR TROLLEY HIT! +${earned}`, false);
    } else if (npc.type === 'bailgadi') {
      this.onToast?.(`🐂 BAIL-GADI RUK GAYI! +${earned}`, false);
    } else if (npc.type === 'tanga') {
      this.onToast?.(`🐎 GHODA TANGA BHADAK GAYA! +${earned}`, false);
    } else if (npc.type === 'cycle') {
      this.onToast?.(`🚲 CYCLE KI GHANTI TRIN-TRIN! +${earned}`, false);
    } else if (npc.type === 'bakra') {
      this.onToast?.(`🐐 BAKRA UCHAL GAYA! +${earned}`, false);
    } else if (npc.isVip) {
      this.spawnSparks(npc.x, npc.y + 1.8, npc.z, '#fde047', 22);
      this.spawnShockwaveRing(npc.x, npc.y + 0.5, npc.z, '#fde047', 5.5, 0.45);
      this.onToast?.(`👑 VIP HIT! ${cleanHitText} (+${earned})`, false);
      soundManager.playMemeSound('mauj', { force: true });
    }

    // Impact ring & combo bonus celebration burst
    this.spawnShockwaveRing(npc.x, npc.y + 0.45, npc.z, this.stats.comboMultiplier >= 3 ? '#f472b6' : '#ffd166', 2.8 + Math.min(2.5, this.stats.comboMultiplier * 0.35), 0.34);
    if (this.stats.combo >= 3 && this.stats.combo % 3 === 0) {
      this.spawnSparks(npc.x, npc.y + 2.0, npc.z, '#38bdf8', 10);
      this.spawnSparks(npc.x, npc.y + 2.0, npc.z, '#f472b6', 10);
      this.spawnSparks(npc.x, npc.y + 2.0, npc.z, '#fde047', 10);
    }

    this.addFloatingText(
      this.stats.combo > 1 ? `💥 x${this.stats.comboMultiplier} +${earned}` : `+${earned}`,
      npc.x, npc.y + 2.4, npc.z, npc.isVip ? '#fde047' : '#ffd166'
    );

    const mass =
      npc.type === 'truck'
        ? 6.5
        : npc.type === 'bus'
        ? 6.0
        : npc.type === 'tractor'
        ? 4.5
        : npc.type === 'car'
        ? 3.8
        : npc.type === 'bailgadi'
        ? 3.4
        : npc.type === 'auto'
        ? 3.0
        : npc.type === 'tanga' || npc.type === 'cow'
        ? 2.4
        : npc.type === 'bike'
        ? 1.4
        : npc.type === 'cycle'
        ? 1.2
        : 1.0;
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
      this.isPlaying = false;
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
    this.spawnShockwaveRing(x, y + 0.35, z, '#ff0055', 12.0, 0.55);
    this.impulseNearbyTrees(x, z, 18, 0, 0, 1.9, true);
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
    if (this.skyUniforms) {
      this.skyUniforms.uTime.value += dt;
    }

    // Keep shadow camera frustum snapped to a coarse 2m grid so texels never shimmer or re-bake unnecessarily
    if (this.dirLight && !this.isSoftwareGl) {
      const snapX = Math.round(this.playerPos.x * 0.5) * 2.0;
      const snapZ = Math.round(this.playerPos.z * 0.5) * 2.0;
      if (snapX !== this.lastDirSnapX || snapZ !== this.lastDirSnapZ) {
        this.lastDirSnapX = snapX;
        this.lastDirSnapZ = snapZ;
        this.dirLight.target.position.set(snapX, 0, snapZ);
        this.dirLight.position.set(
          snapX + this.sunOffsetVec.x,
          this.sunOffsetVec.y,
          snapZ + this.sunOffsetVec.z
        );
      }
    }

    // Gently float golden dust motes / fireflies around the player
    if (this.ambientMotes) {
      const arr = this.ambientMotes.geometry.attributes.position.array as Float32Array;
      const t = this.clock.elapsedTime;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3 + 1] += Math.sin(t * 0.8 + i) * 0.35 * dt;
        const dx = arr[i * 3] - this.playerPos.x;
        const dz = arr[i * 3 + 2] - this.playerPos.z;
        if (dx > 75) arr[i * 3] -= 150;
        else if (dx < -75) arr[i * 3] += 150;
        if (dz > 75) arr[i * 3 + 2] -= 150;
        else if (dz < -75) arr[i * 3 + 2] += 150;
      }
      this.ambientMotes.geometry.attributes.position.needsUpdate = true;
    }

    if (this.fishermanGroups.length > 0) {
      const ft = this.clock.elapsedTime;
      for (let i = 0; i < this.fishermanGroups.length; i++) {
        updateFishermanNpc(this.fishermanGroups[i], ft, i);
      }
    }

    // Animate flowing monsoon rainwater sheet over wet green grass
    if (this.flowingWaterTex) {
      this.flowingWaterTex.offset.x = (this.flowingWaterTex.offset.x + dt * 0.42) % 1;
      this.flowingWaterTex.offset.y = (this.flowingWaterTex.offset.y + dt * 0.28) % 1;
    }

    // Animate Bullock & Tractor Hal plows in the empty plowed fields
    if (this.plowingUnits.length > 0) {
      const pt = this.clock.elapsedTime;
      const soilY = this.mode === 'rainy' ? 0.14 : 0.09;
      for (let i = 0; i < this.plowingUnits.length; i++) {
        const pu = this.plowingUnits[i];
        pu.posAlong += pu.dir * pu.speed * dt;
        if (pu.posAlong >= pu.halfLen) {
          pu.posAlong = pu.halfLen;
          pu.dir = -1;
          pu.rowIdx = (pu.rowIdx + 1) % pu.rows.length;
        } else if (pu.posAlong <= -pu.halfLen) {
          pu.posAlong = -pu.halfLen;
          pu.dir = 1;
          pu.rowIdx = (pu.rowIdx + 1) % pu.rows.length;
        }
        const wx = pu.cx + pu.posAlong;
        const wz = pu.cz + pu.rows[pu.rowIdx];
        const bob = pu.isBullock ? Math.abs(Math.sin(pt * 5.2 + i)) * 0.05 : Math.sin(pt * 24 + i) * 0.02;
        pu.mesh.position.set(wx, soilY + bob, wz);
        pu.mesh.rotation.y = pu.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
        pu.mesh.rotation.z = pu.isBullock ? Math.sin(pt * 4.4 + i) * 0.035 : 0;

        pu.dustAccum += dt;
        if (pu.dustAccum >= 0.42) {
          pu.dustAccum = 0;
          const wakeX = wx - pu.dir * (pu.isBullock ? 2.4 : 2.0);
          if (Math.hypot(wakeX - this.playerPos.x, wz - this.playerPos.z) < 75) {
            this.spawnSparks(wakeX, soilY + 0.25, wz, this.mode === 'rainy' ? '#78350f' : '#92400e', 3);
          }
        }
      }
    }

    // Animate villagers harvesting crops/fruits in fields and carrying them along roads to Gaon Bazaar
    if (this.harvestWorkers.length > 0) {
      const wt = this.clock.elapsedTime;
      const baseWy = this.mode === 'rainy' ? 0.15 : 0.06;
      for (let i = 0; i < this.harvestWorkers.length; i++) {
        const hw = this.harvestWorkers[i];
        if (hw.route.length < 2) continue;

        if (hw.state === 'harvest') {
          hw.timer -= dt;
          if (hw.carryLoad) hw.carryLoad.visible = false;
          hw.mesh.rotation.x = 0.22 + Math.sin(wt * 4.5 + hw.phase) * 0.14;
          if (hw.leftLeg) hw.leftLeg.rotation.x = 0;
          if (hw.rightLeg) hw.rightLeg.rotation.x = 0;
          if (hw.timer <= 0) {
            hw.mesh.rotation.x = 0;
            hw.state = 'toBazaar';
            hw.idx = 0;
            if (hw.carryLoad) hw.carryLoad.visible = true;
          }
        } else if (hw.state === 'sell') {
          hw.timer -= dt;
          if (hw.carryLoad) hw.carryLoad.visible = false;
          hw.mesh.rotation.x = Math.sin(wt * 3.2 + hw.phase) * 0.06;
          if (hw.leftLeg) hw.leftLeg.rotation.x = 0;
          if (hw.rightLeg) hw.rightLeg.rotation.x = 0;
          if (hw.timer <= 0) {
            hw.mesh.rotation.x = 0;
            hw.state = 'toField';
            hw.idx = hw.route.length - 1;
          }
        } else {
          const goingToBazaar = hw.state === 'toBazaar';
          if (hw.carryLoad) hw.carryLoad.visible = goingToBazaar;
          const nextIdx = goingToBazaar ? Math.min(hw.route.length - 1, hw.idx + 1) : Math.max(0, hw.idx - 1);
          const target = hw.route[nextIdx];
          const dx = target.x - hw.mesh.position.x;
          const dz = target.z - hw.mesh.position.z;
          const dist = Math.hypot(dx, dz);

          if (dist < 0.75) {
            hw.idx = nextIdx;
            if (goingToBazaar && hw.idx >= hw.route.length - 1) {
              hw.state = 'sell';
              hw.timer = 2.8 + (i % 3) * 0.7;
            } else if (!goingToBazaar && hw.idx <= 0) {
              hw.state = 'harvest';
              hw.timer = 3.0 + (i % 3) * 0.8;
            }
          } else {
            const step = Math.min(dist, hw.speed * dt);
            hw.mesh.position.x += (dx / dist) * step;
            hw.mesh.position.z += (dz / dist) * step;
            hw.mesh.position.y = baseWy + Math.abs(Math.sin(wt * 8 + hw.phase)) * 0.06;
            hw.mesh.rotation.x = 0;
            hw.mesh.rotation.y = Math.atan2(dx, dz);
            const swing = Math.sin(wt * 9.5 + hw.phase) * 0.55;
            if (hw.leftLeg) hw.leftLeg.rotation.x = swing;
            if (hw.rightLeg) hw.rightLeg.rotation.x = -swing;
          }
        }
      }
    }

    if (this.mode === 'rainy') {
      if (this.rainStreaks && this.rainDropMeta) {
        const sArr = this.rainStreaks.geometry.attributes.position.array as Float32Array;
        const meta = this.rainDropMeta;
        const streakCount = sArr.length / 6;
        const windMul = 1.0 + (this.rainyAtm ? this.rainyAtm.gustStrength * 1.2 : 0.0);
        for (let i = 0; i < streakCount; i++) {
          const speed = meta[i * 4];
          const len = meta[i * 4 + 1];
          const slantX = meta[i * 4 + 2] * windMul;
          const slantZ = meta[i * 4 + 3] * windMul;
          const dx = (slantX / len) * speed * dt;
          const dz = (slantZ / len) * speed * dt;
          sArr[i * 6] += dx;
          sArr[i * 6 + 1] -= speed * dt;
          sArr[i * 6 + 2] += dz;
          sArr[i * 6 + 3] = sArr[i * 6] + slantX;
          sArr[i * 6 + 4] = sArr[i * 6 + 1] - len;
          sArr[i * 6 + 5] = sArr[i * 6 + 2] + slantZ;
          if (sArr[i * 6 + 1] < 0) {
            const nx = this.playerPos.x + (Math.random() - 0.5) * 116;
            const ny = 32 + Math.random() * 14;
            const nz = this.playerPos.z + (Math.random() - 0.5) * 116;
            sArr[i * 6] = nx;
            sArr[i * 6 + 1] = ny;
            sArr[i * 6 + 2] = nz;
            sArr[i * 6 + 3] = nx + slantX;
            sArr[i * 6 + 4] = ny - len;
            sArr[i * 6 + 5] = nz + slantZ;
          }
        }
        this.rainStreaks.geometry.attributes.position.needsUpdate = true;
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
          if (this.dirLight) this.dirLight.intensity = 0.08;
          if (this.hemiLight) this.hemiLight.intensity = 0.1;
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
          if (this.dirLight) this.dirLight.intensity = this.baseDirIntensity;
          if (this.hemiLight) this.hemiLight.intensity = this.baseHemiIntensity;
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
      this.camera.position.lerp(_vecA, 1 - Math.exp(-8 * dt));
      this.camera.lookAt(this.playerPos.x, this.playerPos.y, this.playerPos.z);
    } else if (this.cameraMode === 'chappal') {
      _vecA.set(this.playerPos.x + _forward.x * 0.4, this.playerPos.y + 0.4, this.playerPos.z + _forward.z * 0.4);
      this.camera.position.lerp(_vecA, 1 - Math.exp(-14 * dt));
      _vecB.set(this.playerPos.x + _forward.x * 25, this.playerPos.y - 2, this.playerPos.z + _forward.z * 25);
      this.camera.lookAt(_vecB);
    } else {
      const backDist = this.isBeaten ? 10.5 : 14.5;
      const height = this.isBeaten ? 6.0 : 9.2;
      _vecA.set(this.playerPos.x - _forward.x * backDist, this.playerPos.y + height, this.playerPos.z - _forward.z * backDist);
      this.camera.position.lerp(_vecA, 1 - Math.exp(-6.8 * dt));
      _vecB.set(this.playerPos.x + _forward.x * 5.5, this.playerPos.y + 0.4, this.playerPos.z + _forward.z * 5.5);
      this.camera.lookAt(_vecB);
    }

    if (this.shakeIntensity > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 1.0;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.2);
    }
  }

  public spawnTrailParticle(x: number, y: number, z: number, color: string, size: number = 0.16) {
    if (this.particles.length >= this.particlePoolCap) return;
    this.particles.push({
      x, y, z,
      vx: (Math.random() - 0.5) * 1.4,
      vy: (Math.random() - 0.3) * 1.2,
      vz: (Math.random() - 0.5) * 1.4,
      color,
      size,
      life: 0,
      maxLife: 0.24 + Math.random() * 0.14,
      gravity: 1.5,
    });
  }

  private isSpotClearForTree(
    tx: number,
    tz: number,
    trunkClearR: number,
    isRoadClear?: (x: number, z: number) => boolean,
    housePadOverride?: number
  ): boolean {
    if (Math.abs(tx) > this.mapBound - 8 || Math.abs(tz) > this.mapBound - 8) return false;
    if (isRoadClear && !isRoadClear(tx, tz)) return false;

    const queryPad = trunkClearR + 14;
    const nearby = this.collisionWorld.queryRegion(
      tx - queryPad,
      tz - queryPad,
      tx + queryPad,
      tz + queryPad,
      LAYER_SOLID_WORLD | LAYER_WATER_EDGE | LAYER_FOLIAGE_POLE,
      false
    );
    const housePad = housePadOverride ?? 2.8;
    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      const extraPad =
        c.kind === 'house' || c.kind === 'wall' || c.kind === 'stall' || c.kind === 'ride'
          ? housePad
          : c.kind === 'water'
            ? 2.0
            : c.kind === 'tree'
              ? 1.8
              : 1.4;
      const reqR = trunkClearR + extraPad;
      if (c.shape === 'box') {
        const dx = tx - c.x;
        const dz = tz - c.z;
        const lx = dx * c.cosR - dz * c.sinR;
        const lz = dx * c.sinR + dz * c.cosR;
        const clampedX = Math.max(-c.halfW, Math.min(c.halfW, lx));
        const clampedZ = Math.max(-c.halfD, Math.min(c.halfD, lz));
        const dSq = (lx - clampedX) * (lx - clampedX) + (lz - clampedZ) * (lz - clampedZ);
        if (dSq < reqR * reqR) return false;
      } else {
        const minD = c.radiusXZ + reqR;
        const dx = tx - c.x;
        const dz = tz - c.z;
        if (dx * dx + dz * dz < minD * minD) return false;
      }
    }
    return true;
  }

  private findClearTreeSpot(
    tx: number,
    tz: number,
    trunkClearR: number,
    isRoadClear?: (x: number, z: number) => boolean,
    housePadOverride?: number
  ): { x: number; z: number } | null {
    if (this.isSpotClearForTree(tx, tz, trunkClearR, isRoadClear, housePadOverride)) {
      return { x: tx, z: tz };
    }
    const rings = [3.5, 6.0, 8.5, 11.5, 14.5, 18.0, 22.0, 26.0];
    for (let ri = 0; ri < rings.length; ri++) {
      const r = rings[ri];
      const steps = 12;
      for (let s = 0; s < steps; s++) {
        const ang = (s / steps) * Math.PI * 2 + ri * 0.41;
        const cx = tx + Math.cos(ang) * r;
        const cz = tz + Math.sin(ang) * r;
        if (this.isSpotClearForTree(cx, cz, trunkClearR, isRoadClear, housePadOverride)) {
          return { x: cx, z: cz };
        }
      }
    }
    return null;
  }

  private registerTreePhysics(mesh: THREE.Group, x: number, z: number, radius: number, height: number) {
    // 'XZY' order applies base yaw Y first, then world-aligned Z (tilt X) and X (tilt Z)
    // so impact impulses always bend the trunk away from the actual world strike direction.
    mesh.rotation.order = 'XZY';
    const massFactor = Math.max(0.55, Math.min(2.1, radius * 0.42 + height * 0.04));
    this.treePhysics.push({
      mesh,
      baseRotX: mesh.rotation.x,
      baseRotZ: mesh.rotation.z,
      rotX: 0,
      rotZ: 0,
      velX: 0,
      velZ: 0,
      x,
      z,
      radius,
      height,
      stiffness: 34 / massFactor,
      damping: 4.8 / Math.sqrt(massFactor),
    });
  }

  private impulseNearbyTrees(
    ix: number,
    iz: number,
    impactRadius: number,
    dirX: number,
    dirZ: number,
    strength: number,
    spawnLeaves: boolean = true
  ) {
    const hasDir = Math.hypot(dirX, dirZ) > 0.05;
    for (let i = 0; i < this.treePhysics.length; i++) {
      const tp = this.treePhysics[i];
      const dx = tp.x - ix;
      const dz = tp.z - iz;
      const dist = Math.hypot(dx, dz);
      const maxD = impactRadius + tp.radius;
      if (dist > maxD) continue;
      const falloff = Math.max(0.2, 1 - dist / Math.max(0.5, maxD));
      let nx = hasDir ? dirX : dx;
      let nz = hasDir ? dirZ : dz;
      const nLen = Math.hypot(nx, nz) || 1;
      nx /= nLen;
      nz /= nLen;
      const push = strength * falloff * 1.15;
      tp.velZ -= nx * push;
      tp.velX += nz * push;
      tp.velX = Math.max(-2.4, Math.min(2.4, tp.velX));
      tp.velZ = Math.max(-2.4, Math.min(2.4, tp.velZ));
      if (spawnLeaves && falloff > 0.3) {
        const canopyY = Math.max(2.6, tp.height * 0.62);
        this.spawnSparks(tp.x + nx * 0.6, canopyY, tp.z + nz * 0.6, i % 2 === 0 ? '#5c8f3b' : '#73a344', Math.round(4 + falloff * 5));
      }
    }
  }

  private updateTreePhysics(dt: number) {
    if (this.treePhysics.length === 0) return;
    const step = Math.min(dt, 0.05);
    if (this.treeWakeCooldown > 0) this.treeWakeCooldown -= step;

    // Gentle aerodynamic flyby wake when player zooms close to tree canopies
    const pSpd = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.treeWakeCooldown <= 0 && pSpd > 9.5) {
      const px = this.playerPos.x;
      const pz = this.playerPos.z;
      const py = this.playerPos.y;
      let woke = false;
      for (let i = 0; i < this.treePhysics.length; i++) {
        const tp = this.treePhysics[i];
        if (py > tp.height + 2.8) continue;
        const dx = tp.x - px;
        const dz = tp.z - pz;
        const distSq = dx * dx + dz * dz;
        const wakeR = tp.radius + 4.2;
        if (distSq < wakeR * wakeR) {
          const d = Math.sqrt(distSq) || 1;
          const wakeStr = Math.min(0.45, pSpd * 0.016) * (1 - d / wakeR);
          tp.velZ -= (this.playerVel.x / pSpd) * wakeStr;
          tp.velX += (this.playerVel.z / pSpd) * wakeStr;
          if (Math.random() < 0.25) {
            this.spawnSparks(tp.x, Math.max(2.4, Math.min(py + 0.5, tp.height * 0.72)), tp.z, '#669940', 3);
          }
          woke = true;
        }
      }
      if (woke) this.treeWakeCooldown = 0.22;
    }

    // Second-order damped harmonic spring step for every swayed tree
    for (let i = 0; i < this.treePhysics.length; i++) {
      const tp = this.treePhysics[i];
      if (
        Math.abs(tp.rotX) < 0.0004 &&
        Math.abs(tp.rotZ) < 0.0004 &&
        Math.abs(tp.velX) < 0.0008 &&
        Math.abs(tp.velZ) < 0.0008
      ) {
        if (tp.rotX !== 0 || tp.rotZ !== 0) {
          tp.rotX = 0;
          tp.rotZ = 0;
          tp.velX = 0;
          tp.velZ = 0;
          tp.mesh.rotation.x = tp.baseRotX;
          tp.mesh.rotation.z = tp.baseRotZ;
        }
        continue;
      }
      const ax = -tp.stiffness * tp.rotX - tp.damping * tp.velX;
      const az = -tp.stiffness * tp.rotZ - tp.damping * tp.velZ;
      tp.velX += ax * step;
      tp.velZ += az * step;
      tp.rotX = Math.max(-0.22, Math.min(0.22, tp.rotX + tp.velX * step));
      tp.rotZ = Math.max(-0.22, Math.min(0.22, tp.rotZ + tp.velZ * step));
      tp.mesh.rotation.x = tp.baseRotX + tp.rotX;
      tp.mesh.rotation.z = tp.baseRotZ + tp.rotZ;
    }
  }

  public spawnSparks(x: number, y: number, z: number, color: string, count: number = 8) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.particlePoolCap) break;
      this.particles.push({
        x, y, z,
        vx: (Math.random() - 0.5) * 14,
        vy: Math.random() * 9 + 2,
        vz: (Math.random() - 0.5) * 14,
        color,
        size: Math.random() * 0.28 + 0.14,
        life: 0, maxLife: Math.random() * 0.48 + 0.24,
        gravity: 15,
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

    if (this.particleInst) {
      const activeCount = Math.min(this.particles.length, this.particlePoolCap);
      const camQuat = this.camera.quaternion;
      this.particleInst.count = activeCount;
      for (let i = 0; i < activeCount; i++) {
        const pt = this.particles[i];
        const lifeT = 1 - pt.life / pt.maxLife;
        const s = pt.size * 3.0 * lifeT;
        _dummy.position.set(pt.x, pt.y, pt.z);
        _dummy.quaternion.copy(camQuat);
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        this.particleInst.setMatrixAt(i, _dummy.matrix);
        _colorTmp.set(pt.color).multiplyScalar(Math.max(0.04, lifeT));
        this.particleInst.setColorAt(i, _colorTmp);
      }
      if (activeCount > 0) {
        this.particleInst.instanceMatrix.needsUpdate = true;
        if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
      }
    }

    // Update concentric expanding water surface ripple rings (advected with stream current!)
    for (let i = 0; i < this.waterRipplePool.length; i++) {
      const wr = this.waterRipplePool[i];
      if (!wr.active) continue;
      wr.life += dt;
      if (wr.life < 0) continue; // staggered inner ring wait
      if (!wr.mesh.visible) wr.mesh.visible = true;
      const p = wr.life / wr.maxLife;
      if (p >= 1) {
        wr.active = false;
        wr.mesh.visible = false;
      } else {
        wr.mesh.position.x += wr.vx * dt;
        wr.mesh.position.z += wr.vz * dt;
        const ease = 1 - Math.pow(1 - p, 2);
        wr.mesh.scale.setScalar(0.4 + ease * wr.maxScale);
        (wr.mesh.material as THREE.MeshBasicMaterial).opacity = Math.pow(1 - p, 1.35) * 0.85;
      }
    }

    // Update expanding shockwave rings
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const sw = this.shockwavePool[i];
      if (!sw.active) continue;
      sw.life += dt;
      const p = sw.life / sw.maxLife;
      if (p >= 1) {
        sw.active = false;
        sw.mesh.visible = false;
      } else {
        const ease = 1 - Math.pow(1 - p, 2);
        sw.mesh.scale.setScalar(0.35 + ease * sw.maxScale);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.62;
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
    this.mapBound = (this.mode === 'village' || this.mode === 'rainy') ? VILLAGE_MAP_BOUND : MAP_BOUND;

    if (dailyModeOverride !== undefined) {
      this.isDailyMode = dailyModeOverride;
    }
    this.dailyModifier = getDailyModifier();

    soundManager.stopAmbience();
    soundManager.stopAllVoices();

    // Reset PUBG Blue Zone & schedule a fresh unpredictable safe random spawn on every match
    if (!preserveMatch) {
      this.pendingRandomSpawn = true;
      this.playerVel.set(0, 0, 0);
      this.activeWeapon = 'hawai';
      const isFastZone = this.isDailyMode && this.dailyModifier.id === 'maha_kutai';
      const dailyFactor = isFastZone ? 0.8 : 1.0;
      const phaseSpecs = getBlueZonePhaseSpecs(this.mapBound, dailyFactor);
      this.blueCenterX = 0;
      this.blueCenterZ = 0;
      this.blueRadius = getInitialBlueZoneRadius(this.mapBound);
      const firstSafe = pickNextSafeZoneCenter({
        curX: 0,
        curZ: 0,
        curR: this.blueRadius,
        nextR: phaseSpecs[0].nextR,
        mapBound: this.mapBound,
        phase: 1,
      });
      this.safeCenterX = firstSafe.x;
      this.safeCenterZ = firstSafe.z;
      this.safeRadius = phaseSpecs[0].nextR;
      this.blueZonePhase = 1;
      this.blueZoneTimer = phaseSpecs[0].wait;
      this.blueZoneShrinking = false;
      this.outsideBlueZone = false;
      this.blueZoneDamageAccum = 0;
    }

    this.keys = {};
    this.isJoystickActive = false;
    this.wasKeyMoveActive = false;
    this.touchMove = { x: 0, y: 0 };
    this.smoothTouchMove = { x: 0, y: 0 };
    this.isBoosting = false;
    this.throwCooldown = 0;
    this.bombCooldown = 0;
    this.bombVisibleTimer = 0;
    this.bombScheduleElapsed = [
      10 + Math.random() * 44,
      68 + Math.random() * 44,
      126 + Math.random() * 44,
      184 + Math.random() * 44,
      242 + Math.random() * 44,
    ];
    this.bombScheduleIdx = 0;
    this.rocketUses = 0;
    this.rocketDisabledTimer = 0;
    this.tripleUses = 0;
    this.tripleDisabledTimer = 0;
    this.beatTimer = 0;
    this.stormShootTimer = 0;
    this.rapidFireCd = 0;
    this.shakeIntensity = 0;
    this.mobShoutTimer = 0;
    this.activeEventTimer = 0;
    this.blackoutDuration = 0;
    this.dustStormTimer = 0;
    this.floodTimer = 0;
    this.zeroGravityTimer = 0;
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
    this.spawnGraceTimer = 2.5;
    this.throwTrackers.clear();
    this.isPlaying = startPlaying;

    // Dispose strictly per-world dynamically built buffers/materials without touching shared module caches
    const disposeObject = (obj: THREE.Object3D | null | undefined) => {
      if (!obj) return;
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Points || child instanceof THREE.LineSegments) {
          child.geometry?.dispose?.();
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m?.dispose?.());
          } else {
            child.material?.dispose?.();
          }
        }
      });
    };
    disposeObject(this.groundMesh);
    disposeObject(this.skyDomeMesh);
    disposeObject(this.noiseTerrainGroup);
    disposeObject(this.rainStreaks);
    disposeObject(this.ambientMotes);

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
      this.maxComboThisRun = 0;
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

    this.rebuildWorld(startPlaying, this.isLoading);

    if (startPlaying) {
      this.applyPowerEffect(this.levelConfig.unlockedPower, 4);
      if (!preserveMatch && !this.isLoading) {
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
    this.loadMapLevel(this.currentMap, levelNumber, startPlaying, false);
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
    this.setJoystickActive(false);
    this.wasKeyMoveActive = false;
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

  private handleResizeBound = () => {
    if (this.isDestroyed) return;
    const parent = this.canvas?.parentElement;
    const w = (parent && parent.clientWidth) || window.innerWidth;
    const h = (parent && parent.clientHeight) || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.postProcess) {
      this.postProcess.resize(w, h, this.graphicsQuality);
    }
    if (this.waterReflector) {
      this.waterReflector.resize(w, h, this.graphicsQuality);
    }
  };

  private handleViewportShiftBound = () => {
    this.handleResizeBound();
    window.setTimeout(this.handleResizeBound, 150);
  };

  private setupResize() {
    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('orientationchange', this.handleViewportShiftBound);
    document.addEventListener('fullscreenchange', this.handleViewportShiftBound);
    document.addEventListener('webkitfullscreenchange', this.handleViewportShiftBound);
    if (typeof ResizeObserver !== 'undefined' && this.canvas?.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.handleResizeBound());
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  public destroy() {
    this.isDestroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('orientationchange', this.handleViewportShiftBound);
    document.removeEventListener('fullscreenchange', this.handleViewportShiftBound);
    document.removeEventListener('webkitfullscreenchange', this.handleViewportShiftBound);
    if (this.postProcess) {
      this.postProcess.dispose();
      this.postProcess = null;
    }
    if (this.waterReflector) {
      this.waterReflector.dispose();
      this.waterReflector = null;
    }
    this.waterHandles.forEach((wh) => wh.material.dispose());
    this.waterHandles = [];
    if (this.waterRippleTex) {
      this.waterRippleTex.dispose();
      this.waterRippleTex = null;
    }
    soundManager.stopAmbience();
    cancelAnimationFrame(this.animFrameId);
    this.renderer.dispose();
  }
}
