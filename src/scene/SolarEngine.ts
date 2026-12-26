import type { PlotFrame } from '../data/telemetryPlot';
import { SaturnTelemetryScene } from './SaturnTelemetryScene';
import { SaturnScene, saturnFov, type RingScan } from './SaturnScene';
import * as THREE from 'three';
import { LunarSurveyScene } from './LunarSurveyScene';
import { LunarSurvey } from './LunarSurvey';
import { createNebulaSky, createOrbiter } from './NebulaSky';
import { advanceNebula, createProceduralNebulaSky } from './ProceduralNebula';
import { WORLDS, type WorldKey } from '@/config/worlds';
import type { MarsScreenStationId, MarsStationFocusState, MarsTargetId } from '@/data/marsProjects';
import { LUNAR_LABS, type LunarLabId } from '@/data/lunarLabs';
import { computeLiveLunarPhase, wrapPhase } from '@/composables/useLunarPhase';
import type { HudBearing, HudLockedPlanet } from '@/composables/useHud';
import type { MarsOutpostProjection, MarsOutpostScene, MarsTargetPoint, MarsTerminalQuad } from './MarsOutpostScene';
import {
  ATMOSPHERE_FRAGMENT_SHADER,
  LUNA_SURFACE_FRAGMENT_SHADER,
  LUNA_VERTEX_SHADER,
  MOON_FRAGMENT_SHADER,
  PLANET_SURFACE_FRAGMENT_SHADER,
  PLANET_VERTEX_SHADER,
  URANUS_RING_FRAGMENT_SHADER,
  URANUS_RING_VERTEX_SHADER,
  URANUS_SURFACE_FRAGMENT_SHADER,
} from './shaders/planetShaders';
import {
  PROCEDURAL_URANUS_FRAGMENT,
  PROCEDURAL_URANUS_VERTEX,
} from './shaders/proceduralUranus';

export type FlightSpeedMode = 'cruise' | 'warp';
export type SolarClockMode = 'realtime' | 'slow' | 'manual';
export type MarsSurfacePhase = 'orbit' | 'landing' | 'surface' | 'ascent';

export interface FlyOptions {
  mode?: FlightSpeedMode;
  immediate?: boolean;
}

export type SolarPhaseName = 'Dawn' | 'Day' | 'Dusk' | 'Night';

export interface EngineTelemetry {
  flying: boolean;
  marsBlend: number;
  uranusBlend: number;
  saturnBlend: number;
  ringElevation: number;
  moonBlend: number;
  spacePan: number;
  flightVelocity: number;
  marsVelocity: number;
  railPosition: number;
  au: number;
  plateOpacity: number;
  solarHour: number;
  solarMode: SolarClockMode;
  facingLongitude: number;
  subsolarLongitude: number;
  facingPhase: SolarPhaseName;
  warpFactor: number;
  speedNorm: number;
  rollDeg: number;
  deltaAu: number;
  etaSec: number;
  headingDeg: number;
  bearings: HudBearing[];
  lockedPlanet: HudLockedPlanet | null;
}

export interface SolarEngineCallbacks {
  onReady?: () => void;
  onError?: (error: unknown) => void;
  onTelemetry?: (telemetry: EngineTelemetry) => void;
  onArrived?: (world: WorldKey) => void;
  onEarthHoverChange?: (hovering: boolean) => void;
  onMarsHoverChange?: (hovering: boolean) => void;
  onUranusHoverChange?: (hovering: boolean) => void;
  onMoonHoverChange?: (hovering: boolean) => void;
  onRingScan?: (scan: RingScan | null) => void;
  onEarthriseHoverChange?: (hovering: boolean) => void;
  onEarthriseClick?: () => void;
  onPlanetClick?: () => void;
  onUranusSatellites?: (points: ScreenPoint[]) => void;
  onUranusChapters?: (projection: RingProjection | null) => void;
  onSurveyZoom?: (progress: number) => void;
  onMoonBeacons?: (points: MoonBeaconPoint[]) => void;
  onMarsTargets?: (points: MarsTargetPoint[]) => void;
  onMarsScreenProjection?: (projection: { quad: MarsTerminalQuad; station: MarsScreenStationId; valid: boolean }) => void;
  onMarsPhase?: (phase: MarsSurfacePhase, surfaceVisible: boolean, dust: number) => void;
  onMarsError?: (message: string | null) => void;
}

interface RingPoint { x: number; y: number }
export interface RingProjection { points: RingPoint[]; center: RingPoint; pole: RingPoint }

export interface MoonBeaconPoint {
  id: LunarLabId;
  x: number;
  y: number;
  side: 'left' | 'right';
  visible: boolean;
  opacity: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
  diameter: number;
  side: 'left' | 'right';
  visible: boolean;
}

type SceneIndex = 0 | 1 | 2 | 3 | 4;
const sceneIndex: Record<WorldKey, SceneIndex> = { earth: 0, moon: 3, mars: 1, saturn: 4, uranus: 2 };
const railIndex: Record<WorldKey, number> = { earth: 0, moon: 0, mars: 1, saturn: 2, uranus: 3 };
const worldSpacePan: Record<SceneIndex, number> = { 0: 0, 1: 1, 2: -0.72, 3: -0.18, 4: 1.8 };

const BEARING_META: readonly { key: 'earth' | 'mars' | 'saturn' | 'uranus'; name: string; glyph: string; color: string }[] = [
  { key: 'earth', name: 'EARTH', glyph: '♁', color: '#74ceff' },
  { key: 'mars', name: 'MARS', glyph: '♂', color: '#ff967b' },
  { key: 'saturn', name: 'SATURN', glyph: '♄', color: '#eed59b' },
  { key: 'uranus', name: 'URANUS', glyph: '⛢', color: '#9cd8db' },
];

// Docked relative azimuth offsets (deg) centered on headingDeg so every non-active world
// stays cleanly separated and readable on the compass tape while respecting 3D spatial layout.
const DOCK_BEARING_OFFSETS: Record<SceneIndex, Record<HudBearing['key'], number>> = {
  0: { earth: 0, mars: 38, saturn: 70, uranus: -34 },
  1: { earth: -38, mars: 0, saturn: 34, uranus: 66 },
  2: { earth: 36, mars: -65, saturn: -32, uranus: 0 },
  3: { earth: -14, mars: 34, saturn: 66, uranus: -46 },
  4: { earth: -68, mars: -34, saturn: 0, uranus: 35 },
};

// Selenographic coordinates mapped onto Three.js SphereGeometry's equirectangular UV
// (u = 0.5 prime meridian lies on +X before the initial -PI/2 yaw turns the near side toward +Z).
const LUNAR_BEACON_LOCAL = LUNAR_LABS.map((lab) => {
  const lat = THREE.MathUtils.degToRad(lab.lat);
  const lon = THREE.MathUtils.degToRad(lab.lon);
  const cosLat = Math.cos(lat);
  return {
    id: lab.id,
    dir: new THREE.Vector3(cosLat * Math.cos(lon), Math.sin(lat), -cosLat * Math.sin(lon)).normalize(),
  };
});

// 3 颗莎士比亚外链冰卫星：共面分布在天王星竖环外侧的深空轨道（约 12~16px 写实 3D 迷你冰月）
const URANUS_MOON_ORBIT_RADIUS = 1.94;
const URANUS_CHAPTER_RADIUS = 1.735;
// Angles on the right-hand arc as seen from Uranus's detail dock.
const uranusChapterAngles = [46, 22, -9, -40].map(THREE.MathUtils.degToRad);
const uranusMoonSpecs = [
  { dock: 52, phase: 138, size: 0.043, ice: 0xd0f0f4 }, // Titania · GitHub（左上深空）
  { dock: 2, phase: 38, size: 0.039, ice: 0xe2f8fa },  // Ariel · Email（右上深空）
  { dock: -49, phase: -44, size: 0.035, ice: 0xbce6ee }, // Miranda · Colophon（右下深空）
];

interface UranusMoon {
  mesh: THREE.Mesh;
  radius: number;
  phase: number;
  dock: number;
}

interface SceneWorld {
  key: 'earth' | 'mars' | 'saturn' | 'uranus' | 'moon';
  au: number;
  rim: number;
  flareColor: number;
  lightDir: THREE.Vector3;
  tilt: number;
  spin: number;
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface DockPose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  frame: number;
  dist: number;
}

const { lerp, smoothstep, smootherstep, clamp } = THREE.MathUtils;

function wrapHour(h: number): number {
  return ((h % 24) + 24) % 24;
}

function wrapLongitude(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

function wrap360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function shortestAngleDeg(delta: number): number {
  return ((((delta + 180) % 360) + 360) % 360) - 180;
}

function getPhaseFromLocalHour(hour: number): SolarPhaseName {
  const h = wrapHour(hour);
  if (h >= 5 && h < 7.5) return 'Dawn';
  if (h >= 7.5 && h < 17) return 'Day';
  if (h >= 17 && h < 19.5) return 'Dusk';
  return 'Night';
}

function createSolidTexture(r: number, g: number, b: number, colorSpace: THREE.ColorSpace): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getLocalHourNow(): number {
  const now = new Date();
  return (
    now.getHours() +
    now.getMinutes() / 60 +
    now.getSeconds() / 3600 +
    now.getMilliseconds() / 3600000
  );
}

function getUtcOffsetHours(): number {
  return -new Date().getTimezoneOffset() / 60;
}

function shortestHourDelta(target: number, current: number): number {
  return ((target - current + 36) % 24) - 12;
}

function getSeasonalEarthSun(): { azimuth: number; dir: THREE.Vector3 } {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = (now.getTime() - startOfYear.getTime()) / 86400000;
  const declRad = THREE.MathUtils.degToRad(
    -23.44 * Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365),
  );
  // 从左后方照出细窄的蓝色边缘，让暗面仍能看见城市灯光。
  const sunAzimuth = -2.58;
  const elev = 0.26 + Math.sin(declRad) * 0.16;
  const cosE = Math.cos(elev);
  return {
    azimuth: sunAzimuth,
    dir: new THREE.Vector3(
      Math.sin(sunAzimuth) * cosE,
      Math.sin(elev),
      Math.cos(sunAzimuth) * cosE,
    ).normalize(),
  };
}

function createStarFlareTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const mid = size / 2;
  const core = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.34);
  core.addColorStop(0, 'rgba(255,255,255,0.82)');
  core.addColorStop(0.32, 'rgba(255,255,255,0.22)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  const drawRay = (w: number, h: number) => {
    const g = ctx.createLinearGradient(mid - w, mid - h, mid + w, mid + h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.68)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(mid - w, mid - h);
    ctx.lineTo(mid + w, mid + h);
    ctx.stroke();
  };
  drawRay(mid * 0.85, 0);
  drawRay(0, mid * 0.85);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function evalCubic(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  out.set(
    mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
    mt2 * mt * p0.z + 3 * mt2 * t * p1.z + 3 * mt * t2 * p2.z + t2 * t * p3.z,
  );
  return out;
}

/**
 * 纯原生 Three.js 太阳系引擎（与 Vue 响应式完全解耦）。
 * 目前承载已打磨好的地球（1× 真实天文钟 + 微漂云层 + 射线拖拽）与火星，以及三维往返跃迁。
 */
export class SolarEngine {
  private renderer: THREE.WebGLRenderer | null = null;
  private marsOutpost: MarsOutpostScene | null = null;
  private marsOutpostClassPromise: Promise<typeof MarsOutpostScene> | null = null;
  private marsOutpostPreparing = false;
  private marsOutpostReady = false;
  private marsOutpostFailed = false;
  private marsOutpostAttempts = 0;
  private marsOutpostRetryTimer: number | null = null;
  private static readonly MAX_MARS_OUTPOST_ATTEMPTS = 2;
  private marsSurfaceRequested = false;
  private marsSurfaceProgress = 0;
  private marsSurfacePhase: MarsSurfacePhase = 'orbit';
  private marsHoveredStation: MarsTargetId | null = null;
  private marsPointerX = 0;
  private marsPointerY = 0;
  private marsFocusState: MarsStationFocusState = { station: 'terminal', progress: 0 };
  private readonly marsApproachPosition = new THREE.Vector3();
  private readonly marsApproachTarget = new THREE.Vector3();
  private scene = new THREE.Scene();
  private sky?: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private orbiter?: THREE.Group;
  private orbiterSunLight?: THREE.DirectionalLight;
  readonly skyCursor = new THREE.Vector2();
  private readonly skyPrevCursor = new THREE.Vector2();
  private readonly skyCursorVel = new THREE.Vector2();
  nebulaSpeed = 1;
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
  private callbacks: SolarEngineCallbacks;
  private motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private coarsePointerQuery = window.matchMedia('(pointer: coarse)');
  private disposed = false;
  private ready = false;

  private readonly baseFov = 42;
  private readonly earthSun = getSeasonalEarthSun();
  private readonly worlds: [SceneWorld, SceneWorld, SceneWorld, SceneWorld, SceneWorld];
  private readonly lightUniform = { value: new THREE.Vector3() };
  private readonly moonLightUniform = { value: new THREE.Vector3(0.75, 0.20, 0.63).normalize() };
  private readonly moonEarthshineUniform = { value: 0.48 };
  private readonly cloudShiftUniform = { value: 0 };
  private readonly uranusRimGain = { value: 1 };
  private readonly uranusSunLocal = { value: new THREE.Vector3(-0.6, 0.5, 0.6).normalize() };
  private readonly detailPointer = new THREE.Vector2();
  private readonly detailDrift = new THREE.Vector2();
  private detailBreathElapsed = 0;

  private globes: THREE.Mesh[] = [];
  private worldGroups: THREE.Group[] = [];
  private lunarPhase = computeLiveLunarPhase();
  // Rotate u = 0.5 prime meridian (+X) to face the camera (+Z) so the familiar near side faces us.
  private moonYaw = -Math.PI / 2;
  private moonPitch = 0;
  private readonly moonTarget = new THREE.Vector2(this.moonYaw, 0);
  private readonly moonVelocity = new THREE.Vector2();
  private lunarDrift = 0;
  private lunarTime = 0;
  private survey?: LunarSurvey;
  private lastHoverMoon = false;
  private lastHoverEarthrise = false;
  private moonPointer: { x: number; y: number; lastX: number; lastY: number; time: number; dragged: boolean; braking: boolean } | null = null;
  private readonly moonBeaconWorld = new THREE.Vector3();
  private readonly moonBeaconNormal = new THREE.Vector3();
  private readonly moonBeaconCamDir = new THREE.Vector3();
  private readonly moonScreenCenter = new THREE.Vector3();
  private readonly moonNormalMatrix = new THREE.Matrix3();
  private lastMoonBeaconsSent = false;
  private readonly ringSunDirection = new THREE.Vector3();
  private uranusRings: THREE.Mesh | null = null;
  private readonly uranusAxis = new THREE.Vector3();
  private readonly north = new THREE.Vector3(0, 1, 0);
  private readonly ringTimelineDirection = new THREE.Vector2();
  private readonly ringClock = { value: 0 };
  private readonly ringStrength = { value: 1 };
  private readonly ringTimelineStrength = { value: 0 };
  private readonly chapterPoint = new THREE.Vector3();
  private readonly chapterCameraPosition = new THREE.Vector3();
  private chapterAngle = uranusChapterAngles[0];
  private chapterSpin = 0;
  private targetChapterAngle = this.chapterAngle;
  private chapterViewport = '';
  private readonly satellitePoint = new THREE.Vector3();
  private readonly satelliteRay = new THREE.Vector3();
  private readonly uranusOffset = new THREE.Vector3();
  private readonly uranusScreenCenter = new THREE.Vector3();
  private readonly uranusMoonsGroup = new THREE.Group();
  private readonly uranusMoonOrbitQuat = new THREE.Quaternion();
  private uranusMoonOrbitMat: THREE.LineDashedMaterial | null = null;
  private uranusMoons: UranusMoon[] = [];
  private satelliteElapsed = 0;
  private satellitesPaused = false;
  private flares: { sprite: THREE.Sprite; world: SceneWorld }[] = [];
  private pathLine: THREE.Line | null = null;
  private pathGeometry: THREE.BufferGeometry | null = null;
  private readonly pathSegments = 84;

  private streaks: THREE.LineSegments | null = null;
  private streakGeom: THREE.BufferGeometry | null = null;
  private streakMat: THREE.LineBasicMaterial | null = null;
  private streakAnchors: { pos: THREE.Vector3; weight: number }[] = [];
  private readonly streakColorEarth = new THREE.Color(0x9ed4ff);
  private readonly streakColorMars = new THREE.Color(0xffb48e);
  private readonly streakColorUranus = new THREE.Color(0x9cd8db);
  private readonly streakColorMoon = new THREE.Color(0xd9e4f2);
  private readonly streakHeadColor = new THREE.Color();

  private readonly camPos = new THREE.Vector3();
  private readonly prevCamPos = new THREE.Vector3();
  private readonly camVelocity = new THREE.Vector3(0, 0, -1);
  private readonly lookTarget = new THREE.Vector3();
  private readonly tempLight = new THREE.Vector3();
  private readonly tempSweepLight = new THREE.Vector3();
  private readonly tempFacingDir = new THREE.Vector3();
  private readonly tempInvQuat = new THREE.Quaternion();
  private readonly tempLockCenter = new THREE.Vector3();
  private readonly tempLockOffset = new THREE.Vector3();
  private readonly tempCamForward = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private hasInitializedCam = false;
  private textureLoader = new THREE.TextureLoader();
  private earthMaterial: THREE.ShaderMaterial | null = null;
  private marsMaterial: THREE.ShaderMaterial | null = null;
  private moonMaterial: THREE.ShaderMaterial | null = null;
  private marsTexturePromise: Promise<void> | null = null;
  private readonly lunarPivot = new THREE.Vector3();
  private readonly lunarOrbit = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly earthHaloGain = { value: 1 };
  private earthHalo?: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private moonUpgradePending = false;
  private moonUpgradeTimer: number | null = null;
  private moonTexturePromise: Promise<void> | null = null;
  private earth2kPromise: Promise<void> | null = null;
  private earth4kScheduled = false;
  private earth4kIdleHandle: number | null = null;
  private earth4kTimeoutHandle: number | null = null;
  private earth4kNotBefore = 0;
  private readonly earth4kQueue: { key: 'day' | 'clouds' | 'night'; texture: THREE.Texture }[] = [];

  // 航程状态（锁住曲线端点 + 带刹车加速度惯性，支持零跳变半途折返）
  private readonly cruiseRate = 1 / 3;
  private readonly turnAcceleration = 2.5;
  private logicalWorld: WorldKey = 'earth';
  private destination: SceneIndex = 0;
  private routeFrom: SceneIndex = 0;
  private routeTo: SceneIndex = 0;
  private flightU = 1;
  private flightRate = 0;
  private launch: {
    pos: THREE.Vector3;
    target: THREE.Vector3;
    velocity: THREE.Vector3;
    light: THREE.Vector3;
    roll: number;
    fov: number;
    marsBlend: number;
    uranusBlend: number;
    saturnBlend: number;
    nearRing: number;
    moonBlend: number;
    spacePan: number;
    au: number;
  } | null = null;
  private railPosition = 0;
  private railFrom = 0;
  private railTo = 0;
  private currentAu = 1;
  private currentRoll = 0;
  private currentMarsBlend = 0;
  private currentUranusBlend = 0;
  private saturn?: SaturnScene;
  private plot: PlotFrame | null = null;
  private telemetryScene?: SaturnTelemetryScene;

  setTelemetryPlot(plot: PlotFrame | null) {
    this.plot = plot;
    if (this.ready && this.motionQuery.matches) this.render(0);
  }
  private hoveringSaturn = false;
  private currentSaturnBlend = 0;
  private nearRing = 0;
  private currentMoonBlend = 0;
  private currentSpacePan = 0;
  private detailMode = false;
  private detailPosition = 0;
  private surveyScene?: LunarSurveyScene;
  private activeSurveySite: LunarLabId | null = null;
  private surveyZoom = 0;
  private readonly surveyDirection = new THREE.Vector3();
  private readonly surveyAxis = new THREE.Vector3();
  private readonly surveyRotation = new THREE.Quaternion();
  private readonly surveyAim = new THREE.Quaternion();
  private readonly surveySite = LUNAR_BEACON_LOCAL.find(site => site.id === 'slingshot')!.dir.clone();
  private terminatorSunAngle = 18;
  private terminatorScatter = 16;
  private detailTransition = { from: 0, elapsed: 0.85 };

  // 地球 1× 真实天文钟状态
  private solarMode: SolarClockMode = 'realtime';
  private targetSolarHour = getLocalHourNow();
  private smoothSolarHour = this.targetSolarHour;
  private draggingEarth = false;
  private dragStartX = 0;
  private dragStartHour = this.targetSolarHour;
  private dragInteractiveBlocked = false;
  private lastHoverEarth = false;
  private lastHoverMars = false;
  private lastHoverUranus = false;
  private uranusPointer: { x: number; y: number; lastX: number; dragged: boolean } | null = null;
  private uranusSpinAngle = 0.4;
  private flightHeadingFrom = 0;
  private currentHeadingDeg = 0;
  private hasInitializedHeading = false;

  private textures: THREE.Texture[] = [];
  private sharedPlaceholders = new Set<THREE.Texture>();
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(callbacks: SolarEngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.worlds = [
      {
        key: 'earth',
        au: 1.0,
        rim: 0x71baff,
        flareColor: 0x9ad4ff,
        lightDir: this.earthSun.dir.clone(),
        tilt: 0.2,
        spin: 1.1,
        x: -4.8,
        y: -0.22,
        z: 0,
        radius: 1,
      },
      {
        key: 'mars',
        au: 1.52,
        rim: 0xff8752,
        flareColor: 0xffb38a,
        lightDir: new THREE.Vector3(-0.66, 0.54, -0.36).normalize(),
        tilt: -0.15,
        spin: 0.2,
        x: 4.8,
        y: 0.42,
        z: -5.6,
        radius: 0.76,
      },
      {
        key: 'uranus',
        au: 19.22,
        rim: 0x87dce5,
        flareColor: 0xb8f5f3,
        lightDir: new THREE.Vector3(-0.82, 0.24, -0.44).normalize(),
        tilt: THREE.MathUtils.degToRad(90 - 97.77),
        spin: 0.4,
        x: -23.5,
        y: 1,
        z: -19,
        radius: 1.35,
      },
      {
        key: 'moon',
        au: 1.0,
        rim: 0xd9e4f2,
        flareColor: 0xe6effa,
        // Front-upper-left sunlight so the distant Earthrise glows as a vivid blue-and-white marble
        lightDir: new THREE.Vector3(-0.56, 0.34, 0.75).normalize(),
        tilt: THREE.MathUtils.degToRad(6.68),
        spin: 0,
        x: -4.41,
        y: -3.24,
        z: 15.0,
        radius: 0.62,
      },
      {
        key: 'saturn', au: WORLDS.saturn.au, rim: 0xeed59b, flareColor: 0xffe5ae,
        lightDir: new THREE.Vector3(-.85, .032, .19).normalize(),
        tilt: .23, spin: 0, x: 23, y: 2, z: -18, radius: 1.42,
      },
    ];
    this.lightUniform.value.copy(this.worlds[0].lightDir);
    this.updateMoonLighting();
  }

  private updateMoonLighting(): void {
    const angle = this.lunarPhase * Math.PI * 2;
    // Phase is measured around the observer, with a small roll of the lunar poles.
    this.moonLightUniform.value.set(Math.sin(angle) * Math.cos(0.11),
      Math.sin(angle) * Math.sin(0.11), -Math.cos(angle));
    // Maximum Earthshine near New Moon (angle ~ 0), gentler near Full Moon (angle ~ PI)
    this.moonEarthshineUniform.value = 0.28 + 0.62 * (0.5 + 0.5 * Math.cos(angle));
  }

  setLunarPhase(phase: number): void {
    this.lunarPhase = wrapPhase(phase);
    this.updateMoonLighting();
    if (this.motionQuery.matches && this.ready) this.render(0);
  }

  private localHourToEarthSpin(localHour: number): number {
    const utcHour = localHour - getUtcOffsetHours();
    const subsolarLonDeg = (12 - utcHour) * 15;
    const phi = ((subsolarLonDeg + 180) * Math.PI) / 180;
    return Math.PI / 2 + this.earthSun.azimuth - phi;
  }

  private async loadPlanetTexture(
    name: string,
    colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
  ): Promise<THREE.Texture> {
    const tex = await this.textureLoader.loadAsync(`/textures/${name}.webp`);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    if (this.renderer) {
      tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    }
    return tex;
  }

  private trackTexture(tex: THREE.Texture): THREE.Texture {
    this.textures.push(tex);
    return tex;
  }

  private replaceUniformTexture(
    material: THREE.ShaderMaterial,
    uniformKey: 'heightMap' | 'day' | 'clouds' | 'night' | 'specular',
    nextTex: THREE.Texture,
  ): void {
    const prev = material.uniforms[uniformKey]?.value as THREE.Texture | undefined;
    material.uniforms[uniformKey].value = nextTex;
    this.trackTexture(nextTex);
    if (prev && prev !== nextTex && !this.sharedPlaceholders.has(prev)) {
      const idx = this.textures.indexOf(prev);
      if (idx !== -1) this.textures.splice(idx, 1);
      prev.dispose();
    }
  }

  private async loadEarth2kBundle(requireDay: boolean): Promise<{
    day: THREE.Texture;
    clouds: THREE.Texture | null;
    night: THREE.Texture | null;
    specular: THREE.Texture | null;
  } | null> {
    const [dayRes, cloudsRes, nightRes, specRes] = await Promise.allSettled([
      this.loadPlanetTexture('earth_daymap-2k'),
      this.loadPlanetTexture('earth_clouds-2k'),
      this.loadPlanetTexture('earth_nightmap-2k'),
      this.loadPlanetTexture('earth_specular-2k', THREE.NoColorSpace),
    ]);

    const fulfilled: THREE.Texture[] = [];
    const pick = (res: PromiseSettledResult<THREE.Texture>, label: string): THREE.Texture | null => {
      if (res.status === 'fulfilled') {
        fulfilled.push(res.value);
        return res.value;
      }
      console.warn(`Optional Earth texture "${label}" failed to load; falling back:`, res.reason);
      return null;
    };

    if (this.disposed) {
      [dayRes, cloudsRes, nightRes, specRes].forEach((r) => {
        if (r.status === 'fulfilled') r.value.dispose();
      });
      return null;
    }

    const day = dayRes.status === 'fulfilled' ? dayRes.value : null;
    if (day) fulfilled.push(day);
    const clouds = pick(cloudsRes, 'earth_clouds-2k');
    const night = pick(nightRes, 'earth_nightmap-2k');
    const specular = pick(specRes, 'earth_specular-2k');

    if (!day) {
      fulfilled.forEach((t) => t.dispose());
      if (requireDay) {
        throw dayRes.status === 'rejected' ? dayRes.reason : new Error('Failed to load earth_daymap-2k');
      }
      console.warn('Background Earth 2K daymap failed to load:', dayRes.status === 'rejected' ? dayRes.reason : 'unknown');
      return null;
    }

    return { day, clouds, night, specular };
  }

  private ensureMarsTexture(): Promise<void> {
    if (this.marsTexturePromise) return this.marsTexturePromise;
    this.marsTexturePromise = (async () => {
      try {
        const mars = await this.loadPlanetTexture('mars-2k');
        if (this.disposed || !this.marsMaterial) {
          mars.dispose();
          return;
        }
        this.replaceUniformTexture(this.marsMaterial, 'day', mars);
        if (this.ready && this.motionQuery.matches) this.render(0);
      } catch (err) {
        this.marsTexturePromise = null;
        console.warn('Background Mars texture preload failed:', err);
      }
    })();
    return this.marsTexturePromise;
  }

  private ensureMoonTexture(): Promise<void> {
    if (this.moonTexturePromise) return this.moonTexturePromise;
    this.moonTexturePromise = (async () => {
      try {
        const moon = await this.loadPlanetTexture('moon-2k');
        if (this.disposed || !this.moonMaterial) {
          moon.dispose();
          return;
        }
        this.replaceUniformTexture(this.moonMaterial, 'day', moon);
        this.scheduleMoonUpgrade();
        if (this.ready && this.motionQuery.matches) this.render(0);
      } catch (err) {
        this.moonTexturePromise = null;
        console.warn('Background Moon texture preload failed:', err);
      }
    })();
    return this.moonTexturePromise;
  }

  // Preserve the 2K fallback during flight. Upload one map at a time after docking.
  private scheduleMoonUpgrade(): void {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (this.disposed || !this.moonMaterial || this.moonUpgradePending || this.moonUpgradeTimer !== null ||
        this.routeFrom !== 3 || this.routeTo !== 3 || conn?.saveData ||
        !this.renderer || this.renderer.capabilities.maxTextureSize < 4096) return;
    const uniforms = this.moonMaterial.uniforms;
    if (this.sharedPlaceholders.has(uniforms.day.value)) return;
    const key = uniforms.day.value.image.width < 4096 ? 'day' : 'heightMap';
    if (key === 'heightMap' && uniforms.heightMap.value.image.width > 1) return;
    this.moonUpgradeTimer = window.setTimeout(async () => {
      this.moonUpgradeTimer = null;
      if (this.disposed || this.routeFrom !== 3 || this.routeTo !== 3) return;
      this.moonUpgradePending = true;
      let texture: THREE.Texture | undefined;
      try {
        texture = await (key === 'day' ? this.loadPlanetTexture('moon-4k') :
          this.loadPlanetTexture('moon-height-4k', THREE.NoColorSpace));
        if (this.disposed || !this.renderer || !this.moonMaterial || this.routeFrom !== 3 || this.routeTo !== 3) {
          texture.dispose();
          return;
        }
        this.renderer.initTexture(texture);
        this.replaceUniformTexture(this.moonMaterial, key, texture);
        texture = undefined;
        if (this.motionQuery.matches) this.render(0);
      } catch {
        texture?.dispose();
        return; // An optional layer can be retried on the next visit.
      } finally {
        this.moonUpgradePending = false;
      }
      this.scheduleMoonUpgrade();
    }, key === 'day' ? 450 : 160);
  }

  private ensureEarth2kTextures(): Promise<void> {
    if (this.earth2kPromise) return this.earth2kPromise;
    this.earth2kPromise = (async () => {
      const bundle = await this.loadEarth2kBundle(false);
      if (!bundle) {
        if (!this.disposed) this.earth2kPromise = null;
        return;
      }
      if (this.disposed || !this.earthMaterial) {
        [bundle.day, bundle.clouds, bundle.night, bundle.specular].forEach((t) => t?.dispose());
        return;
      }
      this.replaceUniformTexture(this.earthMaterial, 'day', bundle.day);
      if (bundle.clouds) this.replaceUniformTexture(this.earthMaterial, 'clouds', bundle.clouds);
      if (bundle.night) this.replaceUniformTexture(this.earthMaterial, 'night', bundle.night);
      if (bundle.specular) this.replaceUniformTexture(this.earthMaterial, 'specular', bundle.specular);
      if (this.ready && this.motionQuery.matches) this.render(0);
      this.scheduleEarth4kUpgrade();
    })();
    return this.earth2kPromise;
  }

  private scheduleEarth4kUpgrade(): void {
    if (this.earth4kScheduled || this.disposed) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    this.earth4kScheduled = true;

    const runUpgrade = async () => {
      if (this.disposed || !this.earthMaterial) return;
      const entries = [
        ['day', 'earth_daymap-4k'],
        ['clouds', 'earth_clouds-4k'],
        ['night', 'earth_nightmap-4k'],
      ] as const;
      const results = await Promise.allSettled(
        entries.map(([, name]) => this.loadPlanetTexture(name)),
      );
      if (this.disposed || !this.earthMaterial) {
        results.forEach((r) => {
          if (r.status === 'fulfilled') r.value.dispose();
        });
        return;
      }
      results.forEach((res, idx) => {
        const [uniformKey, name] = entries[idx];
        if (res.status === 'fulfilled') {
          this.earth4kQueue.push({ key: uniformKey, texture: res.value });
        } else {
          console.warn(`Background Earth 4K texture "${name}" skipped:`, res.reason);
        }
      });
      this.scheduleEarth4kUpload();
    };

    this.runEarthTextureTaskWhenIdle(() => void runUpgrade());
  }

  private runEarthTextureTaskWhenIdle(task: () => void): void {
    if (typeof window.requestIdleCallback === 'function') {
      this.earth4kIdleHandle = window.requestIdleCallback(() => {
        this.earth4kIdleHandle = null;
        task();
      }, { timeout: 1400 });
    } else {
      this.earth4kTimeoutHandle = window.setTimeout(() => {
        this.earth4kTimeoutHandle = null;
        task();
      }, 450);
    }
  }

  private scheduleEarth4kUpload(): void {
    if (this.disposed || !this.earth4kQueue.length || this.routeFrom !== 0 || this.routeTo !== 0 ||
        this.earth4kIdleHandle !== null || this.earth4kTimeoutHandle !== null) return;

    const wait = this.earth4kNotBefore - performance.now();
    if (wait > 0) {
      this.earth4kTimeoutHandle = window.setTimeout(() => {
        this.earth4kTimeoutHandle = null;
        this.scheduleEarth4kUpload();
      }, wait);
      return;
    }

    this.runEarthTextureTaskWhenIdle(() => {
      if (!this.renderer || !this.earthMaterial || this.disposed ||
          this.routeFrom !== 0 || this.routeTo !== 0) return;
      if (performance.now() < this.earth4kNotBefore) {
        this.scheduleEarth4kUpload();
        return;
      }

      const next = this.earth4kQueue.shift();
      if (!next) return;
      // Upload only one layer in this idle window, before the next render can bind it.
      try {
        this.renderer.initTexture(next.texture);
        this.replaceUniformTexture(this.earthMaterial, next.key, next.texture);
        if (this.motionQuery.matches) this.render(0);
      } catch (error) {
        next.texture.dispose();
        console.warn(`Background Earth 4K upload "${next.key}" skipped:`, error);
      }
      this.earth4kNotBefore = performance.now() + 160;
      this.scheduleEarth4kUpload();
    });
  }

  async mount(canvas: HTMLCanvasElement, initialWorld: WorldKey = 'earth'): Promise<void> {
    this.logicalWorld = initialWorld;
    const initialIndex = sceneIndex[initialWorld];
    this.destination = initialIndex;
    this.routeFrom = this.destination;
    this.routeTo = this.destination;
    this.flightU = 1;
    this.flightRate = 0;
    this.railPosition = railIndex[initialWorld];

    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      this.renderer.shadowMap.enabled = true;
      // Three.js r187 removed PCFSoftShadowMap (warns & falls back to soft PCFShadowMap with shadow.radius).
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      const earthPlaceholderDay = this.trackTexture(createSolidTexture(14, 24, 42, THREE.SRGBColorSpace));
      const earthPlaceholderBlack = this.trackTexture(createSolidTexture(0, 0, 0, THREE.NoColorSpace));
      const marsPlaceholderDay = this.trackTexture(createSolidTexture(96, 48, 34, THREE.SRGBColorSpace));
      const moonPlaceholderDay = this.trackTexture(createSolidTexture(84, 88, 96, THREE.SRGBColorSpace));
      this.sharedPlaceholders.add(earthPlaceholderDay);
      this.sharedPlaceholders.add(earthPlaceholderBlack);
      this.sharedPlaceholders.add(marsPlaceholderDay);
      this.sharedPlaceholders.add(moonPlaceholderDay);

      const [earthResult, marsResult, moonResult] = await Promise.allSettled([
        this.loadEarth2kBundle(initialIndex === 0 || initialIndex === 3),
        initialIndex === 1 ? this.loadPlanetTexture('mars-2k') : null,
        initialIndex === 3 ? this.loadPlanetTexture('moon-2k') : null,
      ] as const);
      const earthBundle = earthResult.status === 'fulfilled' ? earthResult.value : null;
      const marsTexture = marsResult.status === 'fulfilled' ? marsResult.value : null;
      const moonTexture = moonResult.status === 'fulfilled' ? moonResult.value : null;
      const earthTextures = [earthBundle?.day, earthBundle?.clouds, earthBundle?.night, earthBundle?.specular];
      if (this.disposed || earthResult.status === 'rejected' || marsResult.status === 'rejected' || moonResult.status === 'rejected') {
        [...earthTextures, marsTexture, moonTexture].forEach(tex => tex?.dispose());
        if (this.disposed) return;
        if (earthResult.status === 'rejected') throw earthResult.reason;
        if (marsResult.status === 'rejected') throw marsResult.reason;
        if (moonResult.status === 'rejected') throw moonResult.reason;
      }

      const earthDay = earthBundle?.day ?? earthPlaceholderDay;
      const useTextureNebula =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('nebula') === 'texture';
      const useLegacyUranus =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('uranus') === 'legacy';
      const useProceduralUranus = !useLegacyUranus;
      if (useTextureNebula) {
        const gas = this.trackTexture(this.textureLoader.load('/textures/nebula.webp', () => {
          if (!this.disposed && this.ready && this.motionQuery.matches) this.render(0);
        }));
        gas.wrapS = THREE.MirroredRepeatWrapping;
        gas.wrapT = THREE.MirroredRepeatWrapping;
        this.sky = createNebulaSky(gas, this.worldPosition(this.worlds[0]));
      } else {
        this.sky = createProceduralNebulaSky(this.worldPosition(this.worlds[0]));
      }
      this.orbiter = createOrbiter();
      this.survey = new LunarSurvey();
      const lunarWorld = this.worlds[3];
      this.survey.group.position.set(lunarWorld.x, lunarWorld.y, lunarWorld.z);
      this.survey.group.scale.setScalar(lunarWorld.radius);
      this.scene.add(this.survey.group);
      for (const model of [this.orbiter, this.survey.group]) {
        model.traverse(part => {
          if (!(part instanceof THREE.Mesh)) return;
          if (!this.geometries.includes(part.geometry)) this.geometries.push(part.geometry);
          if (!this.materials.includes(part.material)) this.materials.push(part.material);
        });
      }
      const sunlight = new THREE.DirectionalLight(0xffe4c0, 3.8);
      sunlight.position.set(-2, 3, 1);
      this.orbiterSunLight = sunlight;
      this.scene.add(this.orbiter, sunlight, new THREE.HemisphereLight(0xc9dfff, 0x997866, .82));
      this.geometries.push(this.sky.geometry);
      this.materials.push(this.sky.material);
      this.scene.add(this.sky);
      const earthClouds = earthBundle?.clouds ?? earthPlaceholderBlack;
      const earthNight = earthBundle?.night ?? earthPlaceholderBlack;
      const earthSpecular = earthBundle?.specular ?? earthPlaceholderBlack;
      const marsDay = marsTexture ? this.trackTexture(marsTexture) : marsPlaceholderDay;
      const moonDay = moonTexture ? this.trackTexture(moonTexture) : moonPlaceholderDay;

      const surfaceBase = new THREE.ShaderMaterial({
        uniforms: {
          light: this.lightUniform,
          rim: { value: new THREE.Color() },
          cloudShift: this.cloudShiftUniform,
          clouds: { value: earthPlaceholderBlack },
          night: { value: earthPlaceholderBlack },
          specular: { value: earthPlaceholderBlack },
          day: { value: earthPlaceholderDay },
          isEarth: { value: true },
        },
        vertexShader: PLANET_VERTEX_SHADER,
        fragmentShader: PLANET_SURFACE_FRAGMENT_SHADER,
      });

      const atmosphereBase = new THREE.ShaderMaterial({
        uniforms: {
          light: this.lightUniform,
          rim: { value: new THREE.Color() },
          surfaceRatio: { value: 1 / 1.028 },
          rimGain: { value: 1 },
        },
        vertexShader: PLANET_VERTEX_SHADER,
        fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
      });

      const flareTexture = createStarFlareTexture();
      this.textures.push(flareTexture);

      const sphereGeom = new THREE.SphereGeometry(1, 80, 56);
      this.geometries.push(sphereGeom);

      const dayTextures = [earthDay, marsDay];
      this.worldGroups = [];
      this.globes = this.worlds.map((world, idx) => {
        const group = new THREE.Group();
        group.position.set(world.x, world.y, world.z);
        group.scale.setScalar(world.radius);
        this.worldGroups.push(group);

        let globe: THREE.Mesh;
        if (world.key === 'saturn') {
          this.saturn = new SaturnScene(group, () => {
            if (!this.disposed && this.motionQuery.matches && this.destination === 4) this.render(0);
          });
          globe = this.saturn.globe;
        } else if (world.key === 'moon') {
          const moonMat = new THREE.ShaderMaterial({
            uniforms: {
              day: { value: moonDay },
              heightMap: { value: this.trackTexture(createSolidTexture(128, 128, 128, THREE.NoColorSpace)) },
              light: this.moonLightUniform,
              earthshine: this.moonEarthshineUniform,
            },
            vertexShader: LUNA_VERTEX_SHADER,
            fragmentShader: LUNA_SURFACE_FRAGMENT_SHADER,
          });
          // 显式绑定共享 uniform 引用，避免 ShaderMaterial 构造函数深拷贝断联
          moonMat.uniforms.day.value = moonDay;
          moonMat.uniforms.light = this.moonLightUniform;
          moonMat.uniforms.earthshine = this.moonEarthshineUniform;
          this.moonMaterial = moonMat;
          this.materials.push(moonMat);
          globe = new THREE.Mesh(sphereGeom, moonMat);
          globe.rotation.set(this.moonPitch, this.moonYaw, world.tilt, 'ZXY');
          group.add(globe);
        } else {
          let material: THREE.ShaderMaterial;
          if (world.key === 'uranus' && useProceduralUranus) {
            material = new THREE.ShaderMaterial({
              uniforms: {
                light: this.lightUniform,
                rim: { value: new THREE.Color(world.rim) },
                rimGain: this.uranusRimGain,
                clock: this.ringClock,
                sunLocal: this.uranusSunLocal,
                uBandDepth: { value: 1 },
                uPolarHood: { value: 1 },
                uStorms: { value: 1 },
                uWindSpeed: { value: 1 },
                uLimbHaze: { value: 1 },
                uRingShadow: { value: 1 },
              },
              vertexShader: PROCEDURAL_URANUS_VERTEX,
              fragmentShader: PROCEDURAL_URANUS_FRAGMENT,
            });
            // 显式绑定共享 uniform 引用，避免 ShaderMaterial 构造函数深拷贝断联
            material.uniforms.light = this.lightUniform;
            material.uniforms.rimGain = this.uranusRimGain;
            material.uniforms.clock = this.ringClock;
            material.uniforms.sunLocal = this.uranusSunLocal;
          } else {
            material = surfaceBase.clone();
            // 显式共享 light 与 cloudShift，避免 ShaderMaterial.clone() 深拷贝断联
            material.uniforms.light = this.lightUniform;
            material.uniforms.cloudShift = this.cloudShiftUniform;
            material.uniforms.day.value = dayTextures[idx] ?? earthPlaceholderBlack;
            material.uniforms.isEarth.value = world.key === 'earth';
            material.uniforms.rim.value.setHex(world.rim);

            if (world.key === 'earth') {
              // ShaderMaterial.clone() also clones texture uniforms, so bind the warmed maps after cloning.
              material.uniforms.clouds.value = earthClouds;
              material.uniforms.night.value = earthNight;
              material.uniforms.specular.value = earthSpecular;
              this.earthMaterial = material;
            } else if (world.key === 'mars') {
              this.marsMaterial = material;
            } else {
              material.fragmentShader = URANUS_SURFACE_FRAGMENT_SHADER;
              material.uniforms.rimGain = this.uranusRimGain;
            }
          }

          const haloScale = world.key === 'earth' ? 1.043 : world.key === 'uranus' ? 1.035 : 1.028;
          const air = atmosphereBase.clone();
          air.uniforms.light = this.lightUniform;
          if (world.key === 'earth') air.uniforms.rimGain = this.earthHaloGain;
          air.uniforms.rim.value.setHex(world.rim);
          air.uniforms.surfaceRatio.value = 1 / haloScale;
          if (world.key === 'uranus') air.uniforms.rimGain = this.uranusRimGain;

          this.materials.push(material, air);

          globe = new THREE.Mesh(sphereGeom, material);
          const halo = new THREE.Mesh(sphereGeom, air);
          halo.scale.setScalar(haloScale);
          if (world.key === 'earth') this.earthHalo = halo;

          group.add(globe, halo);
          globe.rotation.set(0, world.spin, world.tilt, 'ZXY');
          if (world.key === 'uranus') {
            this.addUranusRings(group, globe, world);
            this.addUranusMoons(group);
          }
        }
        this.scene.add(group);

        const flareMat = new THREE.SpriteMaterial({
          map: flareTexture,
          color: world.flareColor,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          depthTest: false,
          blending: THREE.AdditiveBlending,
        });
        this.materials.push(flareMat);
        const flare = new THREE.Sprite(flareMat);
        flare.position.set(world.x, world.y, world.z);
        flare.visible = false;
        this.scene.add(flare);
        this.flares.push({ sprite: flare, world });

        return globe;
      });
      surfaceBase.dispose();
      atmosphereBase.dispose();

      // Warm the low-resolution Earth maps even when we start on another planet.
      for (const tex of earthTextures) {
        if (!tex) continue;
        this.trackTexture(tex);
        this.renderer.initTexture(tex);
      }

      // 地球首帧精准对准真实 UTC 天文经度
      this.globes[0].rotation.y = this.localHourToEarthSpin(this.smoothSolarHour);

      // 生长式三维贝塞尔虚线航道
      this.pathGeometry = new THREE.BufferGeometry();
      this.pathGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((this.pathSegments + 1) * 3), 3));
      const pathMat = new THREE.LineDashedMaterial({
        color: 0x9ab8da,
        dashSize: 0.14,
        gapSize: 0.12,
        transparent: true,
        opacity: 0,
      });
      this.geometries.push(this.pathGeometry);
      this.materials.push(pathMat);
      this.pathLine = new THREE.Line(this.pathGeometry, pathMat);
      this.pathLine.frustumCulled = false;
      this.pathLine.visible = false;
      this.scene.add(this.pathLine);

      // 稀疏 3D 迎面微光星尘（顶点色头亮尾淡）
      const innerStreaks = 96;
      const streakCount = innerStreaks + 48;
      const exclusions = this.worlds.map(world => ({ pos: this.worldPosition(world), radius: world.key === 'saturn' ? world.radius * 2.35 : world.radius + 0.95 }));
      this.streakAnchors = Array.from({ length: streakCount }, (_, index) => {
        const inner = index < innerStreaks;
        let p: THREE.Vector3;
        do {
          p = new THREE.Vector3(
            inner ? THREE.MathUtils.randFloat(-12.5, 12.5) : THREE.MathUtils.randFloat(-30, 5),
            THREE.MathUtils.randFloat(-6.8, 6.8),
            inner ? THREE.MathUtils.randFloat(-10.5, 11.5) : THREE.MathUtils.randFloat(-26, -10.5),
          );
        } while (exclusions.some(body => p.distanceToSquared(body.pos) < body.radius ** 2));
        return { pos: p, weight: 0.35 + Math.random() * 0.78 };
      });
      this.streakGeom = new THREE.BufferGeometry();
      this.streakGeom.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(streakCount * 6), 3),
      );
      this.streakGeom.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(streakCount * 6), 3),
      );
      this.streakMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.geometries.push(this.streakGeom);
      this.materials.push(this.streakMat);
      this.streaks = new THREE.LineSegments(this.streakGeom, this.streakMat);
      this.streaks.frustumCulled = false;
      this.streaks.visible = false;
      this.scene.add(this.streaks);

      this.ready = true;
      if (this.destination === 4) this.saturn?.prepare(this.renderer, this.camera);
      this.motionQuery.addEventListener('change', this.handleMotionChange);
      this.resize(window.innerWidth, window.innerHeight);
      this.startLoop();
      this.callbacks.onReady?.();

      if (earthBundle) {
        this.earth2kPromise = Promise.resolve();
        this.scheduleEarth4kUpgrade();
      }
      if (initialIndex === 1) this.marsTexturePromise = Promise.resolve();
      else void this.ensureMarsTexture();
      if (initialIndex === 3) this.moonTexturePromise = Promise.resolve();
      else void this.ensureMoonTexture();
      this.scheduleMoonUpgrade();
    } catch (error) {
      this.callbacks.onError?.(error);
    }
  }

  private handleMotionChange = () => {
    if (this.motionQuery.matches) this.setDetailMode(this.detailMode, true);
    this.startLoop();
  };

  private worldPosition(world: SceneWorld): THREE.Vector3 {
    return new THREE.Vector3(world.x, world.y, world.z);
  }

  private addUranusRings(group: THREE.Group, globe: THREE.Mesh, world: SceneWorld): void {
    const geometry = new THREE.RingGeometry(1.30, 1.83, 180);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        sunDirection: { value: this.ringSunDirection },
        planetRadius: { value: world.radius },
        timelineDirection: { value: this.ringTimelineDirection },
        timelineStrength: this.ringTimelineStrength,
        flowSeconds: this.ringClock,
        flowStrength: this.ringStrength,
      },
      vertexShader: URANUS_RING_VERTEX_SHADER,
      fragmentShader: URANUS_RING_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    const rings = new THREE.Mesh(geometry, material);
    this.uranusRings = rings;
    // The cover sees the rings nearly edge-on. The reading dock opens their right arc.
    rings.rotation.set(THREE.MathUtils.degToRad(-6), THREE.MathUtils.degToRad(66), world.tilt, 'ZYX');
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(rings.quaternion);
    globe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    globe.rotateY(world.spin);
    group.add(rings);
    this.geometries.push(geometry);
    this.materials.push(material);
  }

  private addUranusMoons(group: THREE.Group): void {
    // 共面外轨道：沿天王星 97.77° 倾斜竖轴展开略宽的观测椭圆，保证 3 颗冰月始终在深空外圈清晰可见
    this.uranusMoonOrbitQuat.setFromEuler(
      new THREE.Euler(THREE.MathUtils.degToRad(-4), THREE.MathUtils.degToRad(44), this.worlds[2].tilt, 'ZYX'),
    );

    // 极克制的外圈银青虚线轨道（平时几乎隐形，悬停卫星时轻亮）
    const orbitSegments = 128;
    const orbitPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= orbitSegments; i++) {
      const a = (i / orbitSegments) * Math.PI * 2;
      orbitPoints.push(
        new THREE.Vector3(
          Math.cos(a) * URANUS_MOON_ORBIT_RADIUS,
          Math.sin(a) * URANUS_MOON_ORBIT_RADIUS,
          0,
        ).applyQuaternion(this.uranusMoonOrbitQuat),
      );
    }
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPoints);
    const orbitMat = new THREE.LineDashedMaterial({
      color: 0x9cd8db,
      dashSize: 0.055,
      gapSize: 0.075,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
    });
    const orbitLine = new THREE.Line(orbitGeo, orbitMat);
    orbitLine.computeLineDistances();
    this.uranusMoonOrbitMat = orbitMat;
    this.geometries.push(orbitGeo);
    this.materials.push(orbitMat);
    this.uranusMoonsGroup.add(orbitLine);

    const geometry = new THREE.SphereGeometry(1, 24, 18);
    this.geometries.push(geometry);
    this.uranusMoons = uranusMoonSpecs.map(({ phase, dock, size, ice }, index) => {
      const material = new THREE.ShaderMaterial({
        uniforms: {
          light: this.lightUniform,
          ice: { value: new THREE.Color(ice) },
          pattern: { value: index * 1.9 },
        },
        vertexShader: PLANET_VERTEX_SHADER,
        fragmentShader: MOON_FRAGMENT_SHADER,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.scale.setScalar(size);
      this.materials.push(material);
      this.uranusMoonsGroup.add(mesh);
      return { mesh, radius: URANUS_MOON_ORBIT_RADIUS, phase: THREE.MathUtils.degToRad(phase), dock: THREE.MathUtils.degToRad(dock) };
    });
    this.uranusMoonsGroup.visible = false;
    group.add(this.uranusMoonsGroup);
  }

  setSurvey(site: LunarLabId | null): void {
    this.activeSurveySite = site;
    if (site !== null) {
      const beacon = LUNAR_BEACON_LOCAL.find((entry) => entry.id === site);
      if (beacon) this.surveySite.copy(beacon.dir);
      this.stopMoonSpin();
      this.updateMoonHover(false);
      if (!this.surveyScene) {
        this.surveyScene = new LunarSurveyScene(() => {
          if (this.ready && !this.disposed && this.motionQuery.matches) this.render(0);
        });
        this.surveyScene.setTerminatorParams(this.terminatorSunAngle, this.terminatorScatter / 100);
      }
      this.surveyScene.setSite(site, this.surveyZoom > 0.51);
    } else {
      this.surveyScene?.setSite(null, false);
    }
    if (this.ready && this.motionQuery.matches) this.render(0);
  }

  setTerminatorParams(sunAngle: number, scatter: number): void {
    this.terminatorSunAngle = clamp(sunAngle, -75, 75);
    this.terminatorScatter = clamp(scatter, 0, 100);
    this.surveyScene?.setTerminatorParams(this.terminatorSunAngle, this.terminatorScatter / 100);
    if (this.ready && this.motionQuery.matches && this.surveyZoom > 0) this.render(0);
  }

  private updateSurvey(dt: number, docked: boolean) {
    const activeSite = this.activeSurveySite;
    const ready = activeSite !== null && Boolean(this.surveyScene?.isSiteReady(activeSite));
    const holdInPlace = this.surveyZoom >= 0.66 && Boolean(this.surveyScene?.hasDisplayedSite());
    const goal = activeSite !== null && docked ? (ready || holdInPlace ? 1 : .48) : 0;
    const previous = this.surveyZoom;
    const immediate = !docked || this.motionQuery.matches;
    this.surveyZoom = immediate ? goal : goal > previous
      ? Math.min(goal, previous + dt / 1.65) : Math.max(goal, previous - dt / 1.24);
    if (previous !== this.surveyZoom) this.callbacks.onSurveyZoom?.(this.surveyZoom);
  }

  private focusSurveySite() {
    const center = this.worldGroups[3].position;
    const radius = this.worlds[3].radius;
    const site = this.surveyDirection.copy(this.surveySite).applyQuaternion(this.globes[3].quaternion).normalize();
    const offset = this.camPos.sub(center);
    const distance = offset.length();
    if (distance < 1e-6) return;
    const align = smootherstep(this.surveyZoom, 0, .49);
    const dir = offset.normalize();
    if (dir.dot(site) < -0.999) {
      // Guard against the 180° antipodal vector case so setFromUnitVectors never produces NaN.
      const axis = Math.abs(dir.y) < 0.9
        ? this.surveyAxis.set(0, 1, 0).cross(dir).normalize()
        : this.surveyAxis.set(1, 0, 0).cross(dir).normalize();
      this.surveyRotation.setFromAxisAngle(axis, Math.PI);
    } else {
      this.surveyRotation.setFromUnitVectors(dir, site);
    }
    this.surveyAim.identity().slerp(this.surveyRotation, align);
    offset.applyQuaternion(this.surveyAim);
    const approach = smootherstep(this.surveyZoom, .09, .64);
    offset.multiplyScalar(lerp(distance, radius * 1.31, approach)).add(center);
    this.lookTarget.lerp(center, align);
  }

  setDetailMode(detail: boolean, immediate = false): void {
    if (detail === this.detailMode && !immediate) return;
    this.detailMode = detail;
    if (detail && this.destination === 4) this.clearHover();
    this.stopMoonSpin();
    if (!detail) this.detailPointer.set(0, 0);
    this.detailTransition = { from: this.detailPosition, elapsed: 0 };
    if (immediate || this.motionQuery.matches) {
      this.detailPosition = Number(detail);
      this.detailTransition.elapsed = 1.12;
      this.render(0);
    }
  }

  setUranusDetailPointer(x = 0, y = 0): void {
    this.detailPointer.set(clamp(x, -1, 1), clamp(y, -1, 1));
  }

  setSatellitesPaused(paused: boolean): void {
    this.satellitesPaused = paused;
  }

  setUranusChapter(index: number): void {
    const angle = uranusChapterAngles[index];
    if (angle === undefined) return;
    if (this.detailMode && !this.motionQuery.matches) {
      this.chapterSpin = THREE.MathUtils.clamp(this.chapterSpin + this.targetChapterAngle - angle, -.8, .8);
    }
    this.targetChapterAngle = angle;
    if (this.motionQuery.matches) this.render(0);
  }

  setInteractiveBlocked(blocked: boolean): void {
    this.dragInteractiveBlocked = blocked;
    if (blocked && this.draggingEarth) {
      this.draggingEarth = false;
    }
    if (blocked && this.lastHoverEarth) {
      this.lastHoverEarth = false;
      this.callbacks.onEarthHoverChange?.(false);
    }
    if (blocked) {
      this.resetRingScan();
      this.hoveringSaturn = false;
      this.updateMarsHover(false);
      this.uranusPointer = null;
      this.updateUranusHover(false);
      this.stopMoonSpin();
      this.updateMoonHover(false);
      this.updateEarthriseHover(false);
    }
    if (this.motionQuery.matches) this.render(0);
  }

  private resetRingScan() {
    this.saturn?.clearScan(true);
    this.callbacks.onRingScan?.(null);
  }

  clearHover(): void {
    this.resetRingScan();
    let changed = this.hoveringSaturn;
    this.hoveringSaturn = false;
    if (!this.draggingEarth && this.lastHoverEarth) {
      this.lastHoverEarth = false;
      this.callbacks.onEarthHoverChange?.(false);
      changed = true;
    }
    if (this.lastHoverMars) {
      this.updateMarsHover(false);
      changed = true;
    }
    if (!this.uranusPointer && this.lastHoverUranus) {
      this.lastHoverUranus = false;
      this.callbacks.onUranusHoverChange?.(false);
      changed = true;
    }
    if (!this.moonPointer && this.lastHoverMoon) {
      this.lastHoverMoon = false;
      this.callbacks.onMoonHoverChange?.(false);
      changed = true;
    }
    if (this.lastHoverEarthrise) {
      this.updateEarthriseHover(false);
      changed = true;
    }
    if ((changed || this.destination === 4) && this.motionQuery.matches) this.render(0);
  }

  private canDragEarth(): boolean {
    return (
      this.ready &&
      !this.dragInteractiveBlocked &&
      this.logicalWorld === 'earth' &&
      this.destination === 0 &&
      this.routeFrom === this.routeTo
    );
  }

  isPointerOverEarth(clientX: number, clientY: number): boolean {
    return this.canDragEarth() && this.hitsGlobe(0, clientX, clientY);
  }

  private aimPointer(clientX: number, clientY: number) {
    this.pointerNdc.set(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
  }

  private hitsGlobe(index: SceneIndex, clientX: number, clientY: number): boolean {
    const globe = this.globes[index];
    if (!globe) return false;
    this.aimPointer(clientX, clientY);
    return this.raycaster.intersectObject(globe, false).length > 0;
  }

  isPointerOverMars(x: number, y: number): boolean {
    return this.ready && !this.dragInteractiveBlocked && this.logicalWorld === 'mars' &&
      !this.marsSurfaceRequested && this.marsSurfaceProgress === 0 &&
      this.destination === 1 && this.routeFrom === this.routeTo && this.hitsGlobe(1, x, y);
  }

  private updateMarsHover(hover: boolean): void {
    if (hover === this.lastHoverMars) return;
    this.lastHoverMars = hover;
    this.callbacks.onMarsHoverChange?.(hover);
  }

  private isPointerOverUranus(x: number, y: number): boolean {
    return this.ready && !this.dragInteractiveBlocked && this.logicalWorld === 'uranus' &&
      this.routeFrom === this.routeTo && this.hitsGlobe(2, x, y);
  }

  private updateUranusHover(hover: boolean): void {
    if (hover === this.lastHoverUranus) return;
    this.lastHoverUranus = hover;
    this.callbacks.onUranusHoverChange?.(hover);
    if (this.motionQuery.matches) this.render(0);
  }

  private isPointerOverMoon(x: number, y: number): boolean {
    if (this.activeSurveySite !== null || this.surveyZoom > 0) return false;
    return this.ready && !this.dragInteractiveBlocked && this.logicalWorld === 'moon' &&
      this.destination === 3 && this.routeFrom === this.routeTo && this.hitsGlobe(3, x, y);
  }

  isPointerOverEarthrise(x: number, y: number): boolean {
    return this.ready && !this.dragInteractiveBlocked && this.logicalWorld === 'moon' &&
      !this.surveyZoom && !this.detailMode && this.detailPosition < 0.05 &&
      this.destination === 3 && this.routeFrom === this.routeTo &&
      !this.hitsGlobe(3, x, y) && this.hitsGlobe(0, x, y);
  }

  private updateMoonHover(hover: boolean): void {
    if (hover === this.lastHoverMoon) return;
    this.lastHoverMoon = hover;
    this.callbacks.onMoonHoverChange?.(hover);
    if (this.motionQuery.matches) this.render(0);
  }

  private updateEarthriseHover(hover: boolean): void {
    if (hover === this.lastHoverEarthrise) return;
    this.lastHoverEarthrise = hover;
    this.callbacks.onEarthriseHoverChange?.(hover);
  }

  private stopMoonSpin(): void {
    this.moonPointer = null;
    this.moonVelocity.set(0, 0);
    this.moonTarget.set(this.moonYaw, this.moonPitch);
  }

  private updateMoonSpin(dt: number): void {
    const v = this.moonVelocity;
    const target = this.moonTarget;
    if (!this.moonPointer && v.lengthSq() > 0) {
      // Integrate exponential friction exactly, independent of refresh rate.
      const decay = Math.exp(-3.15 * dt);
      target.addScaledVector(v, (1 - decay) / 3.15);
      v.multiplyScalar(decay);
      if (Math.abs(target.y) >= .52) {
        target.y = clamp(target.y, -.52, .52);
        v.y = 0;
      }
      if (v.lengthSq() < .0001) v.set(0, 0);
    }
    const follow = this.motionQuery.matches ? 1 : 1 - Math.exp(-42 * dt);
    this.moonYaw = lerp(this.moonYaw, target.x, follow);
    this.moonPitch = lerp(this.moonPitch, target.y, follow);
    this.globes[3].rotation.set(this.moonPitch, this.moonYaw, this.worlds[3].tilt, 'ZXY');
  }

  handleMoonPointerDown(x: number, y: number, time = performance.now()): boolean {
    if (!this.isPointerOverMoon(x, y)) return false;
    const braking = this.moonVelocity.lengthSq() > 0;
    this.stopMoonSpin();
    this.moonPointer = { x, y, lastX: x, lastY: y, time, dragged: false, braking };
    this.updateMoonHover(true);
    this.updateEarthriseHover(false);
    if (this.motionQuery.matches) this.render(0);
    return true;
  }

  handleUranusPointerDown(x: number, y: number): boolean {
    if (!this.isPointerOverUranus(x, y)) return false;
    this.uranusPointer = { x, y, lastX: x, dragged: false };
    this.updateUranusHover(true);
    if (this.motionQuery.matches) this.render(0);
    return true;
  }

  handlePointerDown(clientX: number, clientY: number): boolean {
    if (!this.isPointerOverEarth(clientX, clientY)) return false;
    this.draggingEarth = true;
    this.dragStartX = clientX;
    this.dragStartHour = this.smoothSolarHour;
    if (this.motionQuery.matches) this.render(0);
    return true;
  }

  pickSaturnTarget(x: number, y: number): 'ring' | 'moon' | null {
    if (!this.ready || !this.saturn || this.destination !== 4 || this.routeFrom !== this.routeTo ||
        this.detailMode || this.dragInteractiveBlocked) return null;
    this.aimPointer(x, y);
    const hit = this.saturn.pick(this.raycaster, false);
    return hit && hit !== 'globe' ? hit.kind : null;
  }

  overRing(x: number, y: number) {
    return this.pickSaturnTarget(x, y) !== null;
  }

  handlePointerMove(clientX: number, clientY: number, isOverUi: boolean, time = performance.now()): void {
    if (this.ready && this.saturn && this.destination === 4 && !this.detailMode && this.routeFrom === this.routeTo) {
      this.aimPointer(clientX, clientY);
      const hit = isOverUi || this.dragInteractiveBlocked ? null : this.saturn.pick(this.raycaster);
      this.hoveringSaturn = hit === 'globe';
      if (!hit || hit === 'globe') {
        this.saturn.clearScan();
        this.callbacks.onRingScan?.(null);
      } else {
        const anchor =
          hit.kind === 'moon'
            ? (this.saturn.titanScreenPoint(this.camera, window.innerWidth, window.innerHeight) ?? { x: clientX, y: clientY })
            : { x: clientX, y: clientY };
        this.callbacks.onRingScan?.({ ...hit, x: anchor.x, y: anchor.y });
      }
      if (this.motionQuery.matches) this.render(0);
      return;
    }
    const moonPtr = this.moonPointer;
    if (moonPtr) {
      const wasDragging = moonPtr.dragged;
      moonPtr.dragged ||= Math.hypot(clientX - moonPtr.x, clientY - moonPtr.y) >= 5;
      if (moonPtr.dragged) {
        const dx = clientX - (wasDragging ? moonPtr.lastX : moonPtr.x);
        const dy = clientY - (wasDragging ? moonPtr.lastY : moonPtr.y);
        const seconds = clamp((time - moonPtr.time) / 1000, .004, .1);
        const radius = this.worlds[3].radius * window.innerHeight /
          (2 * this.camera.position.distanceTo(this.worldGroups[3].position) * Math.tan(this.camera.fov * Math.PI / 360));
        const scale = 1 / Math.max(90, radius);
        const nextPitch = clamp(this.moonTarget.y + dy * scale, -.52, .52);
        const weight = 1 - Math.exp(-seconds / .045);
        this.moonVelocity.x = lerp(this.moonVelocity.x, dx * scale / seconds, weight);
        this.moonVelocity.y = lerp(this.moonVelocity.y, (nextPitch - this.moonTarget.y) / seconds, weight);
        this.moonVelocity.clampLength(0, 5);
        this.moonTarget.x += dx * scale;
        this.moonTarget.y = nextPitch;
        moonPtr.time = time;
        if (this.motionQuery.matches) this.render(0);
      }
      moonPtr.lastX = clientX;
      moonPtr.lastY = clientY;
      return;
    }
    const pointer = this.uranusPointer;
    if (pointer) {
      const wasDragging = pointer.dragged;
      pointer.dragged ||= Math.hypot(clientX - pointer.x, clientY - pointer.y) >= 5;
      if (pointer.dragged) {
        const deltaSpin = (clientX - (wasDragging ? pointer.lastX : pointer.x)) * 0.012;
        this.globes[2]?.rotateY(deltaSpin);
        this.uranusSpinAngle += deltaSpin;
        if (this.motionQuery.matches) this.render(0);
      }
      pointer.lastX = clientX;
      return;
    }
    this.updateUranusHover(!isOverUi && this.isPointerOverUranus(clientX, clientY));
    const overMoon = !isOverUi && this.isPointerOverMoon(clientX, clientY);
    this.updateMoonHover(overMoon);
    this.updateEarthriseHover(!isOverUi && !overMoon && this.isPointerOverEarthrise(clientX, clientY));
    if (!this.draggingEarth) {
      const over = !isOverUi && this.isPointerOverEarth(clientX, clientY);
      if (over !== this.lastHoverEarth) {
        this.lastHoverEarth = over;
        this.callbacks.onEarthHoverChange?.(over);
        if (this.motionQuery.matches) this.render(0);
      }
      const overMars = !isOverUi && this.isPointerOverMars(clientX, clientY);
      if (overMars !== this.lastHoverMars) {
        this.updateMarsHover(overMars);
        if (this.motionQuery.matches) this.render(0);
      }
      return;
    }
    const dx = clientX - this.dragStartX;
    if (Math.abs(dx) > 3) {
      this.solarMode = 'manual';
    }
    const hoursPerPx = 14 / Math.max(420, window.innerWidth * 0.55);
    this.targetSolarHour = this.dragStartHour + dx * hoursPerPx;
    if (this.motionQuery.matches) {
      this.smoothSolarHour = this.targetSolarHour;
      this.render(0);
    }
  }

  handlePointerUp(clientX?: number, clientY?: number, time = performance.now()): boolean {
    const moonPtr = this.moonPointer;
    if (moonPtr) {
      this.moonPointer = null;
      if (clientX === undefined || this.motionQuery.matches) this.stopMoonSpin();
      else {
        // Pausing before release means placing the globe, not throwing it.
        this.moonVelocity.multiplyScalar(1 - smoothstep(time - moonPtr.time, 24, 110));
        if (this.moonVelocity.length() < .07) this.moonVelocity.set(0, 0);
      }
      if (!moonPtr.braking && clientX !== undefined && clientY !== undefined &&
          !moonPtr.dragged && Math.hypot(clientX - moonPtr.x, clientY - moonPtr.y) < 5 &&
          this.isPointerOverMoon(clientX, clientY)) {
        this.callbacks.onPlanetClick?.();
      }
      const stillOver = clientX !== undefined && clientY !== undefined && this.isPointerOverMoon(clientX, clientY);
      this.updateMoonHover(stillOver);
      return true;
    }
    const pointer = this.uranusPointer;
    if (pointer) {
      this.uranusPointer = null;
      if (clientX !== undefined && clientY !== undefined &&
          !pointer.dragged && Math.hypot(clientX - pointer.x, clientY - pointer.y) < 5 &&
          this.isPointerOverUranus(clientX, clientY)) {
        this.callbacks.onPlanetClick?.();
      }
      this.updateUranusHover(false);
      return true;
    }
    if (!this.draggingEarth) return false;
    this.draggingEarth = false;
    const over =
      typeof clientX === 'number' && typeof clientY === 'number'
        ? this.isPointerOverEarth(clientX, clientY)
        : false;
    this.lastHoverEarth = over;
    this.callbacks.onEarthHoverChange?.(over);
    if (this.motionQuery.matches) this.render(0);
    return true;
  }

  setSolarHourManual(hour: number): void {
    this.solarMode = 'manual';
    this.targetSolarHour = hour;
    const diff = shortestHourDelta(this.targetSolarHour, this.smoothSolarHour);
    this.smoothSolarHour = this.targetSolarHour - diff;
    if (this.motionQuery.matches) {
      this.smoothSolarHour = this.targetSolarHour;
      this.render(0);
    }
  }

  setSolarMode(mode: SolarClockMode): void {
    this.solarMode = mode;
    if (mode === 'realtime') {
      const live = getLocalHourNow();
      this.targetSolarHour = this.smoothSolarHour + shortestHourDelta(live, this.smoothSolarHour);
      if (this.motionQuery.matches) {
        this.smoothSolarHour = live;
        this.targetSolarHour = live;
        this.render(0);
      }
    }
  }

  setMarsSurface(active: boolean): void {
    if (active === this.marsSurfaceRequested) return;
    this.marsSurfaceRequested = active;
    if (active && this.marsOutpostFailed && !this.marsOutpostReady && !this.marsOutpostPreparing) {
      this.retryMarsOutpost();
    } else if (!active) {
      this.clearMarsRetryTimer();
    }
    this.updateMarsHover(false);
    if (this.motionQuery.matches) this.render(0);
  }

  private clearMarsRetryTimer(): void {
    if (this.marsOutpostRetryTimer !== null) {
      window.clearTimeout(this.marsOutpostRetryTimer);
      this.marsOutpostRetryTimer = null;
    }
  }

  private loadMarsOutpostClass(): Promise<typeof MarsOutpostScene> {
    if (!this.marsOutpostClassPromise) {
      this.marsOutpostClassPromise = import('./MarsOutpostScene')
        .then((mod) => mod.MarsOutpostScene)
        .catch((err) => {
          this.marsOutpostClassPromise = null;
          throw err;
        });
    }
    return this.marsOutpostClassPromise;
  }

  prefetchMarsOutpost(): void {
    if (this.disposed || this.marsOutpostReady || this.marsOutpostFailed || this.marsOutpostClassPromise) return;
    void this.loadMarsOutpostClass().catch(() => {});
  }

  retryMarsOutpost(): void {
    if (this.disposed || this.marsOutpostReady || this.marsOutpostPreparing) return;
    this.clearMarsRetryTimer();
    this.marsOutpostFailed = false;
    this.marsOutpostAttempts = 0;
    this.callbacks.onMarsError?.(null);
    if (this.renderer && this.logicalWorld === 'mars') {
      void this.prepareMarsOutpost(this.renderer);
    }
  }

  private async prepareMarsOutpost(renderer: THREE.WebGLRenderer): Promise<void> {
    if (this.marsOutpostPreparing || this.marsOutpostReady || this.marsOutpostFailed) return;
    this.clearMarsRetryTimer();
    this.marsOutpostPreparing = true;
    this.marsOutpostAttempts += 1;
    const afterPaint = () => new Promise<void>((resolve) => {
      requestAnimationFrame(() => window.setTimeout(resolve, 0));
    });

    try {
      const OutpostCtor = await this.loadMarsOutpostClass();
      await afterPaint();
      if (this.disposed || this.logicalWorld !== 'mars') return;
      const outpost = new OutpostCtor({
        onModelLoaded: () => {
          if (!this.disposed && this.marsOutpostReady && this.motionQuery.matches && this.marsSurfaceProgress >= 0.5) {
            this.render(0);
          }
        },
      });
      outpost.setHoveredStation(this.marsHoveredStation);
      outpost.setPointer(this.marsPointerX, this.marsPointerY);
      outpost.setStationFocus(this.marsFocusState.station, this.marsFocusState.progress, true);
      this.marsOutpost = outpost;

      await afterPaint();
      if (this.disposed || this.logicalWorld !== 'mars') return;
      outpost.prepareEnvironment(renderer);

      await afterPaint();
      if (this.disposed || this.logicalWorld !== 'mars') return;
      await outpost.compileMaterials(renderer);

      await afterPaint();
      if (this.disposed || this.logicalWorld !== 'mars') return;
      outpost.warmUp(renderer, this.motionQuery.matches);
      this.marsOutpostReady = true;
      this.marsOutpostFailed = false;
      this.marsOutpostAttempts = 0;
      this.callbacks.onMarsError?.(null);
    } catch (error) {
      console.warn(`Mars outpost warm-up failed (attempt ${this.marsOutpostAttempts}/${SolarEngine.MAX_MARS_OUTPOST_ATTEMPTS}):`, error);
      this.marsOutpostReady = this.marsOutpost !== null;
      if (!this.marsOutpostReady && !this.disposed && this.logicalWorld === 'mars') {
        if (this.marsOutpostAttempts < SolarEngine.MAX_MARS_OUTPOST_ATTEMPTS) {
          this.marsOutpostRetryTimer = window.setTimeout(() => {
            this.marsOutpostRetryTimer = null;
            if (!this.disposed && this.logicalWorld === 'mars' && !this.marsOutpostReady && !this.marsOutpostPreparing) {
              void this.prepareMarsOutpost(renderer);
            }
          }, 1200);
        } else {
          this.marsOutpostFailed = true;
          this.callbacks.onMarsError?.('火星前哨站 3D 场景加载失败，请重试或返回轨道。');
        }
      }
    } finally {
      this.marsOutpostPreparing = false;
      if (!this.disposed) {
        if (!this.marsOutpostReady) {
          this.marsOutpost?.dispose();
          this.marsOutpost = null;
        }
        if (this.motionQuery.matches && this.marsOutpostReady && this.marsSurfaceRequested) this.render(0);
      }
    }
  }

  setMarsDishTargeted(targeted: boolean): void {
    this.marsHoveredStation = targeted ? 'pulseim' : null;
    this.marsOutpost?.setDishTargeted(targeted);
    if (this.motionQuery.matches && this.marsSurfaceProgress >= 0.5) this.render(0);
  }

  setMarsHoveredStation(id: MarsTargetId | null): void {
    this.marsHoveredStation = id;
    this.marsOutpost?.setHoveredStation(id);
    if (this.motionQuery.matches && this.marsSurfaceProgress >= 0.5) this.render(0);
  }

  setMarsSurfacePointer(nx = 0, ny = 0): void {
    this.marsPointerX = clamp(nx, -0.5, 0.5);
    this.marsPointerY = clamp(ny, -0.5, 0.5);
    this.marsOutpost?.setPointer(this.marsPointerX, this.marsPointerY);
  }

  setMarsStationFocus(focus: MarsStationFocusState): void {
    this.marsFocusState = { station: focus.station, progress: focus.progress };
    this.marsOutpost?.setStationFocus(focus.station, focus.progress);
    if (this.motionQuery.matches && this.marsSurfaceProgress >= 0.5) this.render(0);
  }

  private updateMarsSurface(dt: number): boolean {
    const target = Number(this.marsSurfaceRequested);
    const previous = this.marsSurfaceProgress;
    const step = dt / 1.75;
    const progress = this.motionQuery.matches ? target : previous + clamp(target - previous, -step, step);
    this.marsSurfaceProgress = progress;

    const surfaceVisible = progress >= 0.5;
    const phase = progress === target
      ? (surfaceVisible ? 'surface' : 'orbit')
      : (target === 1 ? 'landing' : 'ascent');
    if (progress !== previous || phase !== this.marsSurfacePhase) {
      this.marsSurfacePhase = phase;
      // Cover the scene switch with the thickest part of the atmospheric dust.
      const dust = smootherstep(progress, 0.27, 0.47) * (1 - smootherstep(progress, 0.53, 0.75));
      this.callbacks.onMarsPhase?.(phase, surfaceVisible, dust);
    }
    return surfaceVisible;
  }

  resize(width: number, height: number): void {
    if (!this.renderer || width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.resetRingScan();
    this.hoveringSaturn = false;
    if (this.ready) {
      const compact = width <= 760;
      this.saturn?.frame(this.getDockPose(4, compact, this.camera.aspect).pos, compact);
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(width, height, false);
    if (this.ready) this.render(0);
  }

  flyTo(target: WorldKey, options: FlyOptions = {}): boolean {
    this.logicalWorld = target;
    const nextIdx = sceneIndex[target];
    this.uranusPointer = null;
    this.updateUranusHover(false);
    this.stopMoonSpin();
    this.updateMoonHover(false);
    this.updateEarthriseHover(false);
    if (nextIdx !== 1) {
      this.updateMarsHover(false);
    }
    if (!this.ready) {
      this.destination = nextIdx;
      this.dockAtDestination();
      return false;
    }
    this.hoveringSaturn = false;
    this.resetRingScan();
    if (nextIdx === 4 && this.renderer) this.saturn?.prepare(this.renderer, this.camera);
    if (nextIdx === 1) {
      void this.ensureMarsTexture();
      this.prefetchMarsOutpost();
    } else if (nextIdx === 0 || nextIdx === 3) {
      this.clearMarsRetryTimer();
      void this.ensureEarth2kTextures();
      if (nextIdx === 3) void this.ensureMoonTexture();
    } else {
      this.clearMarsRetryTimer();
    }
    const immediate = Boolean(options.immediate || this.motionQuery.matches);

    if (nextIdx !== 0) {
      this.draggingEarth = false;
      if (this.lastHoverEarth) {
        this.lastHoverEarth = false;
        this.callbacks.onEarthHoverChange?.(false);
      }
    }

    if (immediate) {
      this.destination = nextIdx;
      this.dockAtDestination();
      if (this.ready) this.render(0);
      this.scheduleEarth4kUpload();
      return false;
    }

    const flying = this.routeFrom !== this.routeTo;
    if (nextIdx === this.destination && !flying) {
      this.railPosition = railIndex[target];
      return false;
    }
    const reversing = flying && (nextIdx === this.routeTo || (nextIdx === this.routeFrom && !this.launch));
    if (!reversing) {
      this.flightHeadingFrom = this.currentHeadingDeg;
      this.updateMarsHover(false);
      this.launch = flying || this.detailPosition > 0.001 ? {
        pos: this.camPos.clone(),
        target: this.lookTarget.clone(),
        velocity: this.camVelocity.clone().clampLength(0, 20),
        light: this.lightUniform.value.clone(),
        roll: this.currentRoll,
        fov: this.camera.fov,
        marsBlend: this.currentMarsBlend,
        uranusBlend: this.currentUranusBlend,
        moonBlend: this.currentMoonBlend,
        saturnBlend: this.currentSaturnBlend,
        nearRing: this.nearRing,
        spacePan: this.currentSpacePan,
        au: this.currentAu,
      } : null;
      this.railFrom = this.railPosition;
      this.railTo = railIndex[target];
      this.routeFrom = this.destination;
      this.routeTo = nextIdx;
      this.flightU = 0;
      this.flightRate = options.mode === 'warp' ? 1 / 0.7 : this.cruiseRate;
      this.updateFlightPath();
    } else if (nextIdx === this.routeTo) {
      this.railTo = railIndex[target];
    } else {
      this.railFrom = railIndex[target];
    }
    this.destination = nextIdx;
    return this.routeFrom !== this.routeTo;
  }

  private dockAtDestination(): void {
    this.routeFrom = this.destination;
    this.routeTo = this.destination;
    this.flightU = 1;
    this.flightRate = 0;
    this.launch = null;
    this.railPosition = railIndex[this.logicalWorld];
    this.scheduleMoonUpgrade();
  }

  private completeFlight(dt: number): void {
    const wasFlying = this.routeFrom !== this.routeTo;
    if (wasFlying && this.destination===4 && this.detailMode && !this.motionQuery.matches) {
      // History can navigate straight to the dashboard. Begin the dive only after docking.
      this.detailPosition = 0;
      this.detailTransition = { from: 0, elapsed: 0 };
    }
    this.dockAtDestination();
    this.render(dt);
    if (wasFlying) {
      // Leave the arrival title and its camera transition time to settle.
      this.earth4kNotBefore = performance.now() + 1800;
      this.callbacks.onArrived?.(this.logicalWorld);
      this.scheduleEarth4kUpload();
    }
  }

  private easeFlight(u: number): number {
    const w = 1 - Math.pow(1 - clamp(u, 0, 1), 1.28);
    return smootherstep(w, 0, 1);
  }

  private easeFlightDerivative(u: number): number {
    const cu = clamp(u, 0, 1);
    if (cu <= 0 || cu >= 1) return 0;
    const oneMinusU = 1 - cu;
    const w = 1 - Math.pow(oneMinusU, 1.28);
    const dwDu = 1.28 * Math.pow(oneMinusU, 0.28);
    const dsDw = 30 * w * w * (1 - w) * (1 - w);
    return dsDw * dwDu;
  }

  private getDockPose(worldIdx: SceneIndex, compact: boolean, aspect: number, detail = 0): DockPose {
    const world = this.worlds[worldIdx];
    const earth = worldIdx === 0;
    const uranus = worldIdx === 2;
    const moon = worldIdx === 3;
    // 仅对已支持双态的星球（天王星 / 月球）应用 detail 偏移，防止跨星飞行时残留 detailPosition 拽偏地球/火星
    const d = (uranus || moon) ? detail : 0;
    const desktopZoom = earth
      ? Math.min(1.16, 0.74 * aspect)
      : uranus
        ? Math.min(0.43, 0.30 * aspect)
        : moon
          ? Math.min(0.70, 0.44 * aspect)
          : Math.min(1.02, 0.68 * aspect);
    const coverZoom = compact
      ? uranus
        ? Math.min(0.28, aspect * 0.56)
        : moon
          ? Math.min(0.395, aspect * 0.74)
          : Math.min(0.62, 1.14 * aspect)
      : desktopZoom;
    const detailZoom = compact
      ? (moon ? Math.min(0.30, aspect * 0.58) : Math.min(0.235, aspect * 0.47))
      : (moon ? Math.min(0.52, aspect * .34) : Math.min(.61, aspect * .345));
    const saturn = worldIdx === 4;
    const zoom = saturn ? (compact ? Math.min(.43, aspect * .82) : Math.min(.93, aspect * .56))
      : lerp(coverZoom, detailZoom, d);
    const frame = world.radius / zoom;
    const coverX = compact ? (uranus || moon ? 0.0 : 0.17) : earth ? 0.78 : uranus ? 0.41 : moon ? 0.45 : 0.72;
    const coverY = compact ? (uranus ? -0.58 : moon ? -0.44 : -0.29) : earth ? 0.27 : uranus ? 0.02 : moon ? -0.02 : 0.11;
    const detailX = compact ? 0 : (moon ? -0.55 : -0.81);
    const detailY = compact ? (moon ? -0.58 : -0.63) : 0.02;
    const offset = (saturn ? (compact ? .05 : .63) : lerp(coverX, detailX, d)) * aspect;
    const offsetY = saturn ? (compact ? -.29 : -.057) : lerp(coverY, detailY, d);
    const dist = frame / Math.tan(THREE.MathUtils.degToRad((saturn ? saturnFov : this.baseFov) / 2));
    const pos = new THREE.Vector3(
      world.x - offset * frame,
      world.y + offsetY * frame,
      world.z + dist,
    );
    const target = new THREE.Vector3(pos.x, pos.y, world.z);
    return { pos, target, frame, dist };
  }

  private updateFlightPath(): void {
    if (!this.pathGeometry || !this.pathLine) return;
    const from = this.worldPosition(this.worlds[this.routeFrom]);
    const to = this.worldPosition(this.worlds[this.routeTo]);
    from.z -= 0.6;
    to.z -= 0.6;
    const control = this.routeFrom === 4 || this.routeTo === 4
      ? from.clone().lerp(to, .5).add(new THREE.Vector3(0, -3, 3))
      : this.routeFrom === 2 || this.routeTo === 2
      ? from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, -2.5, 2.8))
      : this.routeFrom === 3 || this.routeTo === 3
        ? from.clone().lerp(to, 0.5).add(new THREE.Vector3(-1.4, -0.9, 0.8))
        : new THREE.Vector3(0.2, -2.5, -2.2);
    const curve = new THREE.QuadraticBezierCurve3(from, control, to);
    const position = this.pathGeometry.getAttribute('position');
    for (let i = 0; i <= this.pathSegments; i++) {
      const point = curve.getPoint(i / this.pathSegments);
      position.setXYZ(i, point.x, point.y, point.z);
    }
    position.needsUpdate = true;
    this.pathLine.computeLineDistances();
  }

  private startLoop(): void {
    if (!this.renderer) return;
    if (this.motionQuery.matches) {
      this.renderer.setAnimationLoop(null);
      this.completeFlight(0);
      return;
    }
    let previous: number | undefined;
    let renderedReducedFrame = false;
    this.renderer.setAnimationLoop((time) => {
      if (this.disposed) return;
      if (this.motionQuery.matches) {
        // History navigation can leave a media query matching before its change event is delivered.
        if (!renderedReducedFrame) {
          renderedReducedFrame = true;
          this.completeFlight(0);
        }
        previous = undefined;
        return;
      }
      renderedReducedFrame = false;
      const elapsed = Math.min((time - (previous ?? time)) / 1000, 0.05);
      previous = time;

      if (this.routeFrom !== this.routeTo) {
        const goal = this.destination === this.routeTo ? 1 : 0;
        const targetRate = goal === 1 ? this.cruiseRate : -this.cruiseRate;
        const previousRate = this.flightRate;
        const rateStep = this.turnAcceleration * elapsed;
        this.flightRate += clamp(targetRate - this.flightRate, -rateStep, rateStep);
        this.flightU = clamp(
          this.flightU + ((previousRate + this.flightRate) * elapsed) / 2,
          0,
          1,
        );
        if (this.flightU === goal) {
          this.completeFlight(elapsed);
          return;
        }
      }

      this.cloudShiftUniform.value = (this.cloudShiftUniform.value + elapsed * 0.0022) % 1;
      if (this.globes[1]) this.globes[1].rotation.y += elapsed * 0.09;
      this.render(elapsed);
    });
  }

  private render(dt: number): void {
    if (!this.renderer || !this.ready) return;
    const flying = this.routeFrom !== this.routeTo;
    if (!flying && this.logicalWorld === 'mars') {
      if (!this.marsOutpostReady && !this.marsOutpostPreparing && !this.marsOutpostFailed && this.marsOutpostRetryTimer === null) {
        void this.prepareMarsOutpost(this.renderer);
      }
      if (this.marsOutpostReady && this.updateMarsSurface(dt) && this.marsOutpost) {
        const descent = smootherstep(this.marsSurfaceProgress, 0.5, 1);
        const projection: MarsOutpostProjection | undefined = this.marsOutpost.render(
          this.renderer,
          descent,
          dt,
          this.motionQuery.matches,
        );
        if (projection) {
          this.callbacks.onMarsTargets?.(projection.targets);
          this.callbacks.onMarsScreenProjection?.({
            quad: projection.screenQuad,
            station: projection.quadStation,
            valid: projection.quadValid,
          });
        }
        return;
      }
    }
    const compact = window.innerWidth <= 760;
    const aspect = this.camera.aspect;
    const narrowUranusFlight = compact && (this.routeFrom === 2 || this.routeTo === 2);
    const home = this.worlds[0];
    const marsWorld = this.worlds[1];
    const fromWorld = this.worlds[this.routeFrom];
    const toWorld = this.worlds[this.routeTo];
    this.updateSurvey(dt, !flying && this.destination === 3);
    const detail = this.detailTransition;
    const duration = this.destination === 4 ? 1.12 : .85;
    detail.elapsed = Math.min(duration, detail.elapsed + dt);
    const delay = this.destination === 4 && !this.detailMode ? .2 : 0;
    this.detailPosition = lerp(detail.from, Number(this.detailMode), smootherstep(detail.elapsed, delay, duration));
    this.updateUranusDetailMotion(
      dt,
      !flying && (this.logicalWorld === 'uranus' || this.logicalWorld === 'moon'),
      compact,
    );
    const earthDock = this.getDockPose(0, compact, aspect);
    const marsDock = this.getDockPose(1, compact, aspect);
    const moonDock = this.getDockPose(3, compact, aspect);

    const s = flying ? this.easeFlight(this.flightU) : 1;
    const fromMars = this.launch?.marsBlend ?? Number(this.routeFrom === 1);
    const toMars = Number(this.routeTo === 1);
    const marsBlend = lerp(fromMars, toMars, s);
    const fromUranus = this.launch?.uranusBlend ?? Number(this.routeFrom === 2);
    const toUranus = Number(this.routeTo === 2);
    const uranusBlend = lerp(fromUranus, toUranus, s);
    const saturnBlend = lerp(this.launch?.saturnBlend ?? Number(this.routeFrom === 4), Number(this.routeTo === 4), s);
    const saturnPresence = smootherstep(saturnBlend, .01, .48);
    this.worldGroups[4].visible = saturnPresence > .001;
    if (this.worldGroups[4].visible) {
      this.worldGroups[4].scale.setScalar(this.worlds[4].radius * saturnPresence);
    }
    const fromMoon = this.launch?.moonBlend ?? Number(this.routeFrom === 3);
    const toMoon = Number(this.routeTo === 3);
    const moonBlend = lerp(fromMoon, toMoon, s);

    // Smoothly recede Mars & Uranus into distant starlight as the camera enters cislunar space
    // so they never abruptly pop out on arrival or pop in on departure.
    const outerWorldMask = Math.min(1, smootherstep(moonBlend, 0.0, 0.14) + smootherstep(saturnBlend, .78, .99));
    const marsPresence = lerp(1, smootherstep(marsBlend, 0.26, 0.82), outerWorldMask);
    const uranusPresence = lerp(1, smootherstep(uranusBlend, 0.26, 0.82), outerWorldMask);
    const cislunarHop =
      (this.routeFrom === 0 && this.routeTo === 3) ||
      (this.routeFrom === 3 && this.routeTo === 0);
    const moonPresence =
      this.routeFrom !== 3 && this.routeTo !== 3 && moonBlend < 0.001
        ? 0
        : (cislunarHop || !flying)
          ? 1
          : smootherstep(moonBlend, 0.14, 0.62);

    if (this.worldGroups[1]) {
      this.worldGroups[1].visible = marsPresence > 0.002;
      if (this.worldGroups[1].visible) {
        this.worldGroups[1].scale.setScalar(marsWorld.radius * marsPresence);
      }
    }
    if (this.worldGroups[2]) {
      this.worldGroups[2].visible = uranusPresence > 0.002;
      if (this.worldGroups[2].visible) {
        const uranusRadius = this.worlds[2].radius * uranusPresence;
        this.worldGroups[2].scale.setScalar(uranusRadius);
        if (this.uranusRings) {
          (this.uranusRings.material as THREE.ShaderMaterial).uniforms.planetRadius.value = Math.max(
            0.001,
            uranusRadius,
          );
        }
      }
    }
    if (this.worldGroups[3]) {
      this.worldGroups[3].visible = moonPresence > 0.002;
      if (this.worldGroups[3].visible) {
        this.worldGroups[3].scale.setScalar(this.worlds[3].radius * moonPresence);
      }
    }
    const fromPan = this.launch?.spacePan ?? worldSpacePan[this.routeFrom];
    const toPan = worldSpacePan[this.routeTo];
    const spacePan = lerp(fromPan, toPan, s);
    const flightDir = this.routeTo > this.routeFrom ? 1 : -1;
    const flightVelocity =
      flying && !this.motionQuery.matches
        ? flightDir * this.easeFlightDerivative(this.flightU) * this.flightRate
        : 0;
    const marsVelocity =
      flying && !this.motionQuery.matches
        ? (toMars - fromMars) *
          this.easeFlightDerivative(this.flightU) *
          this.flightRate
        : 0;

    const warpedTime = 1 - Math.pow(1 - clamp(this.flightU, 0, 1), 1.28);
    const warpFactor = flying ? Math.pow(Math.sin(Math.PI * warpedTime), 1.45) : 0;

    if (!flying) {
      const dock = this.getDockPose(this.destination, compact, aspect, this.detailPosition);
      this.camPos.copy(dock.pos);
      this.lookTarget.copy(dock.target);
      if (this.destination === 1 && this.marsSurfaceProgress > 0) {
        const dive = smootherstep(this.marsSurfaceProgress, 0, 0.5);
        this.camPos.lerp(this.marsApproachPosition.set(
          marsWorld.x - marsWorld.radius * 0.19,
          marsWorld.y + marsWorld.radius * 0.28,
          marsWorld.z + marsWorld.radius * 1.46,
        ), dive);
        this.lookTarget.lerp(this.marsApproachTarget.set(
          marsWorld.x + marsWorld.radius * 0.08,
          marsWorld.y + marsWorld.radius * 0.12,
          marsWorld.z,
        ), dive);
      }
      if (this.destination === 2 || this.destination === 3) {
        // Move the camera and its target together, keeping the rim and ring in the same plane.
        const worldPerPixel = (2 * dock.frame / window.innerHeight) * this.detailPosition;
        const x = -3.6 * worldPerPixel * this.detailDrift.x;
        const y = 2.6 * worldPerPixel * this.detailDrift.y;
        this.camPos.x += x;
        this.camPos.y += y;
        this.lookTarget.x += x;
        this.lookTarget.y += y;
      }
    } else if (!this.launch && this.routeFrom === 0 && this.routeTo === 3 && !this.detailMode) {
      const cp1 = new THREE.Vector3(
        earthDock.pos.x - 1.15,
        earthDock.pos.y - 0.85,
        earthDock.pos.z + 4.9,
      );
      const cp2 = new THREE.Vector3(
        moonDock.pos.x - 1.05,
        moonDock.pos.y + 0.55,
        moonDock.pos.z - 2.9,
      );
      evalCubic(earthDock.pos, cp1, cp2, moonDock.pos, s, this.camPos);

      const lookS = this.easeFlight(clamp(this.flightU * 1.06, 0, 1));
      const lcp1 = new THREE.Vector3(earthDock.target.x + 0.25, earthDock.target.y - 0.45, home.z + 2.8);
      const lcp2 = new THREE.Vector3(moonDock.target.x + 0.15, moonDock.target.y + 0.25, this.worlds[3].z - 2.6);
      evalCubic(earthDock.target, lcp1, lcp2, moonDock.target, lookS, this.lookTarget);
    } else if (!this.launch && this.routeFrom === 3 && this.routeTo === 0 && !this.detailMode) {
      const cp1 = new THREE.Vector3(
        moonDock.pos.x - 1.65,
        moonDock.pos.y + 0.65,
        moonDock.pos.z - 4.1,
      );
      const cp2 = new THREE.Vector3(
        earthDock.pos.x - 0.85,
        earthDock.pos.y + 0.4,
        earthDock.pos.z + 5.2,
      );
      evalCubic(moonDock.pos, cp1, cp2, earthDock.pos, s, this.camPos);

      const lookS = this.easeFlight(clamp(this.flightU * 1.08, 0, 1));
      const lcp1 = new THREE.Vector3(moonDock.target.x - 0.3, moonDock.target.y + 0.5, this.worlds[3].z - 3.4);
      const lcp2 = new THREE.Vector3(earthDock.target.x + 0.2, earthDock.target.y, home.z + 1.8);
      evalCubic(moonDock.target, lcp1, lcp2, earthDock.target, lookS, this.lookTarget);
    } else if (!this.launch && this.routeFrom === 0 && this.routeTo === 1 && !this.detailMode) {
      const cp1 = new THREE.Vector3(
        home.x - 1.5,
        home.y + 1.45,
        Math.max(earthDock.pos.z + 3.8, 7.6),
      );
      const cp2 = new THREE.Vector3(
        marsWorld.x + 1.5,
        marsWorld.y + 1.25,
        marsDock.pos.z + 4.8,
      );
      evalCubic(earthDock.pos, cp1, cp2, marsDock.pos, s, this.camPos);

      const lookS = this.easeFlight(clamp(this.flightU * 1.12, 0, 1));
      const lcp1 = new THREE.Vector3(home.x + 0.8, home.y - 0.3, home.z - 1.5);
      const lcp2 = new THREE.Vector3(marsWorld.x + 0.35, marsWorld.y + 0.15, marsWorld.z);
      evalCubic(earthDock.target, lcp1, lcp2, marsDock.target, lookS, this.lookTarget);
    } else if (!this.launch && this.routeFrom === 1 && this.routeTo === 0 && !this.detailMode) {
      const cp1 = new THREE.Vector3(
        marsWorld.x + 1.8,
        marsWorld.y + 1.35,
        Math.max(earthDock.pos.z + 3.2, 6.6),
      );
      const cp2 = new THREE.Vector3(
        home.x - 1.2,
        home.y - 0.55,
        earthDock.pos.z + 5.6,
      );
      evalCubic(marsDock.pos, cp1, cp2, earthDock.pos, s, this.camPos);

      const lookS = this.easeFlight(clamp(this.flightU * 1.12, 0, 1));
      const lcp1 = new THREE.Vector3(marsWorld.x - 2.2, marsWorld.y + 0.1, marsWorld.z + 2.4);
      const lcp2 = new THREE.Vector3(earthDock.target.x + 0.35, earthDock.target.y, home.z);
      evalCubic(marsDock.target, lcp1, lcp2, earthDock.target, lookS, this.lookTarget);
    } else {
      const from = this.launch ?? this.getDockPose(this.routeFrom, compact, aspect);
      const to = this.getDockPose(this.routeTo, compact, aspect, this.destination === this.routeTo ? this.detailPosition : 0);
      // Portrait viewports need more room for the two discs during the camera handoff.
      const lift = narrowUranusFlight
        ? Math.max(25, Math.abs(from.pos.x - to.pos.x) * 1.25) * Math.max(1, 0.46 / aspect)
        : Math.min(4, 1.8 + from.pos.distanceTo(to.pos) * 0.05);
      const turn = narrowUranusFlight ? 0.08 : 0.36;
      // Keep the cruise arc in front of both worlds before descending to the destination.
      const cruiseZ = Math.max(from.pos.z, to.pos.z) + lift;
      const cp1 = this.launch
        ? from.pos.clone().addScaledVector(this.launch.velocity, 0.15)
        : new THREE.Vector3(lerp(from.pos.x, to.pos.x, turn), from.pos.y + 1.35, cruiseZ);
      const cp2 = new THREE.Vector3(lerp(from.pos.x, to.pos.x, 1 - turn), to.pos.y + 1.1, cruiseZ);
      evalCubic(from.pos, cp1, cp2, to.pos, s, this.camPos);
      this.lookTarget.copy(from.target).lerp(to.target, s);
      // Ease away from the dock framing while the camera passes between the worlds.
      const midFlight = Math.sin(Math.PI * s);
      if (!narrowUranusFlight) {
        this.lookTarget.x = lerp(this.lookTarget.x, lerp(fromWorld.x, toWorld.x, s), midFlight * 0.45);
      }
    }

    // Orbit the camera and aim point together about Luna. The far Earth
    // moves by parallax while the near disc stays anchored in the layout.
    const earthrise = smootherstep(moonBlend, 0.46, 0.96);
    this.worldGroups[0].scale.setScalar(home.radius * (1 - earthrise * (compact ? 0.58 : 0.36)));
    this.earthHaloGain.value = 1 + 1.45 * earthrise;
    if (this.earthHalo) {
      const scale = 1.043 + .072 * earthrise;
      this.earthHalo.scale.setScalar(scale);
      this.earthHalo.material.uniforms.surfaceRatio.value = 1 / scale;
    }
    if (earthrise > 0) {
      const moon = this.worlds[3];
      const pivot = this.lunarPivot.set(moon.x, moon.y, moon.z);
      const yaw = compact ? -aspect * 0.32 : lerp(-0.035, -0.135 * aspect, this.detailPosition);
      const pitch = compact ? lerp(-0.082, -0.055, this.detailPosition) : lerp(-0.046, -0.114, this.detailPosition);
      // A redirected flight already starts at the transformed camera pose.
      const dockWeight = this.launch ? (this.routeTo === 3 ? s : 0) : earthrise;
      const arrival = this.routeFrom === 0 && this.routeTo === 3 && !this.launch && flying
        ? smootherstep(this.flightU, .39, .65) * (1 - smootherstep(this.flightU, .65, .99)) : 0;
      const orbit = this.lunarOrbit.set(
        pitch * dockWeight + (compact ? .08 : .24) * arrival,
        yaw * dockWeight + (compact ? .17 : .30) * arrival, 0,
      );
      this.camPos.sub(pivot).applyEuler(orbit).add(pivot);
      this.lookTarget.sub(pivot).applyEuler(orbit).add(pivot);
    }

    const atMoon = !flying && this.destination === 3;
    const animateLuna = atMoon && !this.motionQuery.matches && !this.dragInteractiveBlocked;
    if (animateLuna) this.lunarTime += dt;
    if (!atMoon || this.motionQuery.matches) this.lunarDrift = 0;
    else {
      const idle = animateLuna && !this.surveyZoom && !this.moonPointer && !this.detailMode && this.moonVelocity.lengthSq() < .01;
      this.lunarDrift = lerp(this.lunarDrift, Number(idle), 1 - Math.exp(-dt * 1.6));
      const drift = this.lunarDrift * moonDock.frame * (compact ? .006 : .012);
      const x = drift * Math.sin(this.lunarTime * .16);
      const y = drift * .7 * Math.sin(this.lunarTime * .21);
      this.camPos.x += x;
      this.lookTarget.x += x;
      this.camPos.y += y;
      this.lookTarget.y += y;
    }

    const nearRing = !flying && this.destination === 4 ? this.detailPosition : 0;
    const ringFov = nearRing && this.saturn ? this.saturn.approach(this.camPos, this.lookTarget, nearRing, aspect) : saturnFov;
    if (this.surveyZoom > 0) this.focusSurveySite();
    if (this.hasInitializedCam && dt > 0.0001) {
      this.camVelocity.subVectors(this.camPos, this.prevCamPos).divideScalar(dt);
    } else {
      this.camVelocity.set(0, 0, -1);
    }
    this.prevCamPos.copy(this.camPos);
    this.hasInitializedCam = true;

    const dockFov = lerp(this.baseFov, ringFov, saturnBlend);
    const launchFov = this.launch ? lerp(this.baseFov, saturnFov, this.launch.saturnBlend) : this.baseFov;
    const nextFov = dockFov + (narrowUranusFlight ? 22 : 13.5) * warpFactor +
      (this.launch ? (this.launch.fov - launchFov) * (1 - s) : 0);
    if (Math.abs(this.camera.fov - nextFov) > (flying ? 0.02 : 0)) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.lookTarget);

    let rollRad = nearRing * .30;
    if (nearRing) this.camera.rotateZ(rollRad);
    if (flying) {
      const dir = this.routeTo > this.routeFrom ? 1 : -1;
      rollRad = dir * 0.052 * Math.sin(Math.PI * s) + (this.launch?.roll ?? 0) * (1 - s);
      this.camera.rotateZ(rollRad);
    }

    this.currentRoll = rollRad;

    // 地球 1× 真实天文钟自转更新
    if (this.solarMode === 'slow' && !this.motionQuery.matches) {
      this.targetSolarHour += dt * (24 / 75);
      this.smoothSolarHour = this.targetSolarHour;
    } else if (this.solarMode === 'realtime') {
      const live = getLocalHourNow();
      this.targetSolarHour = this.smoothSolarHour + shortestHourDelta(live, this.smoothSolarHour);
    }
    if (this.motionQuery.matches || dt <= 0) {
      this.smoothSolarHour = this.targetSolarHour;
    } else if (this.solarMode !== 'slow') {
      const k = 1 - Math.exp(-dt * (this.draggingEarth ? 14 : 7));
      this.smoothSolarHour += (this.targetSolarHour - this.smoothSolarHour) * k;
    }
    if (this.globes[0]) {
      this.globes[0].rotation.y = this.localHourToEarthSpin(this.smoothSolarHour);
    }

    this.tempLight.copy(this.launch?.light ?? fromWorld.lightDir).lerp(toWorld.lightDir, s).normalize();
    if (flying) {
      const sweepAngle = Math.sin(Math.PI * s) * (this.routeTo > this.routeFrom ? 0.26 : -0.26);
      this.tempSweepLight
        .set(
          this.tempLight.x * Math.cos(sweepAngle) - this.tempLight.z * Math.sin(sweepAngle),
          this.tempLight.y + 0.08 * Math.sin(Math.PI * s),
          this.tempLight.x * Math.sin(sweepAngle) + this.tempLight.z * Math.cos(sweepAngle),
        )
        .normalize();
      this.lightUniform.value.copy(this.tempSweepLight);
    } else {
      this.lightUniform.value.copy(this.tempLight);
      if (this.destination === 2) {
        this.lightUniform.value.lerp(this.tempSweepLight.set(0.84, 0.20, -0.46).normalize(), this.detailPosition).normalize();
      }
    }
    if (nearRing) this.lightUniform.value.lerp(this.tempSweepLight.set(-.46,.32,-.84).normalize(), nearRing).normalize();
    this.ringSunDirection.copy(this.lightUniform.value).applyQuaternion(this.camera.quaternion);
    const leavingRing = this.nearRing > 0;
    this.nearRing = flying ? (this.launch?.nearRing ?? 0)*(1-s) : nearRing;
    if (this.worldGroups[4].visible || leavingRing) this.saturn?.update(this.camera, this.ringSunDirection, dt, this.motionQuery.matches, this.nearRing);
    if (!this.motionQuery.matches && (flying || this.destination === 2)) this.ringClock.value += dt;
    this.ringStrength.value = 1 - .75 * this.detailPosition;
    const rings = this.uranusRings;
    const globe = this.globes[2];
    if (rings && globe && this.worldGroups[2]?.visible) {
      const view = compact ? 0 : this.detailPosition;
      const inclination = THREE.MathUtils.degToRad(66 - 30 * view);
      if (rings.rotation.y !== inclination) {
        rings.rotation.x = THREE.MathUtils.degToRad(-6 - .78 * view);
        rings.rotation.y = inclination;
        this.uranusAxis.set(0, 0, 1).applyQuaternion(rings.quaternion);
        globe.quaternion.setFromUnitVectors(this.north, this.uranusAxis);
        globe.rotateY(this.uranusSpinAngle);
      }
    }
    this.updateUranusChapters(dt, !compact && aspect >= 1.1 && !flying &&
      this.logicalWorld === 'uranus' && this.detailMode && this.detailPosition === 1 &&
      !this.dragInteractiveBlocked);
    if (flying || this.destination === 2) {
      if (!this.detailMode || flying || this.motionQuery.matches) this.chapterSpin = 0;
      const turn = this.chapterSpin * (1 - Math.exp(-dt * 5));
      this.chapterSpin -= turn;
      const spinStep = this.motionQuery.matches ? 0 : dt * 0.04 + turn;
      this.globes[2]?.rotateY(spinStep);
      this.uranusSpinAngle += spinStep;
    }
    if (this.globes[2]) {
      this.tempInvQuat.copy(this.globes[2].quaternion).invert();
      this.uranusSunLocal.value
        .copy(this.ringSunDirection)
        .applyQuaternion(this.tempInvQuat)
        .normalize();
    }

    // 生长式三维贝塞尔虚线航道
    if (this.pathLine && this.pathGeometry) {
      const pathMat = this.pathLine.material as THREE.LineDashedMaterial;
      if (flying && warpFactor > 0.02) {
        const head = smootherstep(this.flightU, 0.06, 0.52);
        const tail = smootherstep(this.flightU, 0.42, 0.86);
        const [startFrac, endFrac] = [tail, head];
        const startIdx = Math.floor(startFrac * this.pathSegments);
        const count = Math.max(0, Math.ceil((endFrac - startFrac) * this.pathSegments) + 1);
        this.pathGeometry.setDrawRange(startIdx, count);
        pathMat.opacity = 0.56 * Math.sin(Math.PI * clamp(this.flightU, 0, 1));
        this.pathLine.visible = count > 1 && pathMat.opacity > 0.01;
      } else {
        this.pathLine.visible = false;
      }
    }

    // 远方十字星芒融化
    for (const { sprite, world } of this.flares) {
      if (!flying || (world !== fromWorld && world !== toWorld)) {
        sprite.visible = false;
        continue;
      }
      const dist = this.camera.position.distanceTo(sprite.position);
      const relativeSize = world.key === 'saturn'
        ? world.radius * Math.tan(this.baseFov * Math.PI / 360) / Math.tan(this.camera.fov * Math.PI / 360)
        : world.radius;
      const farGlow = smoothstep(dist, relativeSize * 8.2, relativeSize * 13.0);
      // The screen-space flare bypasses depth testing. Fade it before lunar occultation
      // and melt it out smoothly alongside receding planets during cislunar transitions.
      const worldPresence = world === marsWorld
        ? marsPresence
        : world === this.worlds[2]
          ? uranusPresence
          : world === this.worlds[4] ? saturnPresence : world === this.worlds[3]
            ? moonPresence
            : 1;
      const flareVisibility = (world === home ? 1 - earthrise : 1) * smoothstep(worldPresence, 0.0, 0.22);
      const opacity = flareVisibility * farGlow * 0.62 * Math.sin(Math.PI * clamp(this.flightU, 0, 1));
      sprite.visible = opacity > 0.01;
      if (sprite.visible) {
        sprite.material.opacity = opacity;
        const scale = world.radius * (1.8 + farGlow * 1.3);
        sprite.scale.set(scale, scale, 1);
      }
    }

    // 稀疏 3D 迎面微光星尘
    if (this.streaks && this.streakGeom && this.streakMat) {
      if (flying && warpFactor > 0.03) {
        const speedMag = Math.min(this.camVelocity.length(), 20);
        const trailVec = this.camVelocity
          .clone()
          .normalize()
          .multiplyScalar(0.14 + speedMag * 0.068 * warpFactor);
        this.streakHeadColor
          .copy(this.streakColorEarth)
          .lerp(this.streakColorMars, marsBlend)
          .lerp(this.streakColorUranus, uranusBlend);
        if (this.routeFrom === 3 || this.routeTo === 3) {
          const moonWeight = this.routeTo === 3 ? s : 1 - s;
          this.streakHeadColor.lerp(this.streakColorMoon, moonWeight * 0.85);
        }
        const posAttr = this.streakGeom.attributes.position as THREE.BufferAttribute;
        const colAttr = this.streakGeom.attributes.color as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const cArr = colAttr.array as Float32Array;
        for (let i = 0; i < this.streakAnchors.length; i++) {
          const { pos, weight } = this.streakAnchors[i];
          const base = i * 6;
          arr[base] = pos.x - trailVec.x * weight * 0.2;
          arr[base + 1] = pos.y - trailVec.y * weight * 0.2;
          arr[base + 2] = pos.z - trailVec.z * weight * 0.2;
          arr[base + 3] = pos.x + trailVec.x * weight;
          arr[base + 4] = pos.y + trailVec.y * weight;
          arr[base + 5] = pos.z + trailVec.z * weight;

          const headBright = 0.45 + 0.55 * weight;
          cArr[base] = this.streakHeadColor.r * headBright;
          cArr[base + 1] = this.streakHeadColor.g * headBright;
          cArr[base + 2] = this.streakHeadColor.b * headBright;
          cArr[base + 3] = 0;
          cArr[base + 4] = 0;
          cArr[base + 5] = 0;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        this.streakMat.opacity = 0.72 * warpFactor;
        this.streaks.visible = true;
      } else {
        this.streaks.visible = false;
      }
    }

    const goal = this.destination === this.routeTo ? 1 : 0;
    const distToGoal = Math.abs(goal - this.flightU);
    const plateOpacity = flying ? smoothstep(distToGoal, 0.03, 0.24) * 0.78 : 1;
    const au = flying
      ? lerp(this.launch?.au ?? fromWorld.au, toWorld.au, s)
      : this.worlds[this.destination].au;
    this.currentAu = au;
    this.currentMarsBlend = marsBlend;
    this.currentUranusBlend = uranusBlend;
    this.currentMoonBlend = moonBlend;
    this.currentSaturnBlend = saturnBlend;
    this.currentSpacePan = spacePan;
    if (flying) this.railPosition = lerp(this.railFrom, this.railTo, s);
    if (this.logicalWorld === 'uranus' && !this.satellitesPaused && !this.motionQuery.matches) this.satelliteElapsed += dt;
    // 移动端同步隐藏 3D 卫星组，防止小屏下球体误入标题区域
    this.uranusMoonsGroup.visible = !compact && this.logicalWorld === 'uranus' && !flying &&
      !this.dragInteractiveBlocked;
    if (this.uranusMoonOrbitMat) {
      const targetOrbitOpacity = (this.satellitesPaused ? 0.34 : 0.11) * (1 - this.detailPosition);
      const k = dt > 0 ? 1 - Math.exp(-dt * 10) : 1;
      this.uranusMoonOrbitMat.opacity += (targetOrbitOpacity - this.uranusMoonOrbitMat.opacity) * k;
    }
    if (this.uranusMoonsGroup.visible) this.updateUranusMoons(true);

    if (this.destination === 3) this.updateMoonSpin(dt);
    const showMoonBeacons = this.surveyZoom === 0 &&
      !compact &&
      !flying &&
      this.logicalWorld === 'moon' &&
      this.destination === 3 &&
      !this.detailMode &&
      this.detailPosition < 0.001 &&
      !this.dragInteractiveBlocked;
    this.updateMoonBeacons(showMoonBeacons);

    const activeHour = wrapHour(
      this.solarMode === 'manual' ? this.targetSolarHour : this.smoothSolarHour,
    );
    const utcHour = activeHour - getUtcOffsetHours();
    const subsolarLongitude = wrapLongitude((12 - utcHour) * 15);
    let facingLongitude = wrapLongitude(subsolarLongitude + THREE.MathUtils.radToDeg(-this.earthSun.azimuth));
    const earthGlobe = this.globes[0];
    if (earthGlobe) {
      this.tempFacingDir
        .set(
          this.camera.position.x - home.x,
          this.camera.position.y - home.y,
          this.camera.position.z - home.z,
        )
        .normalize();
      this.tempInvQuat.copy(earthGlobe.quaternion).invert();
      this.tempFacingDir.applyQuaternion(this.tempInvQuat);
      const phi = ((Math.atan2(this.tempFacingDir.z, -this.tempFacingDir.x) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      facingLongitude = wrapLongitude((phi / (Math.PI * 2)) * 360 - 180);
    }
    const facingPhase = getPhaseFromLocalHour(utcHour + facingLongitude / 15);

    const speedNorm = flying ? clamp(this.camVelocity.length() / 18, 0, 1) : 0;
    const rollDeg = flying ? THREE.MathUtils.radToDeg(rollRad) : 0;
    const deltaAu = flying ? Math.abs(this.worlds[this.destination].au - au) : 0;
    const etaSec = flying ? distToGoal / Math.max(Math.abs(this.flightRate), 0.08) : 0;

    const lookDx = this.lookTarget.x - this.camera.position.x;
    const lookDz = this.lookTarget.z - this.camera.position.z;
    const camYawDeg = wrap360(THREE.MathUtils.radToDeg(Math.atan2(lookDx, -lookDz)));

    const getDockedHeading = (idx: SceneIndex): number => {
      if (idx === 0) return wrap360(facingLongitude);
      if (idx === 1) return wrap360(THREE.MathUtils.radToDeg(this.globes[1]?.rotation.y ?? this.worlds[1].spin));
      if (idx === 4) return 180;
      if (idx === 3) return wrap360(THREE.MathUtils.radToDeg(this.moonYaw + Math.PI / 2) + 180);
      return wrap360(THREE.MathUtils.radToDeg(this.uranusSpinAngle));
    };

    let targetHeadingDeg: number;
    if (flying) {
      const toHeading = getDockedHeading(this.routeTo);
      const baseHeading = wrap360(
        this.flightHeadingFrom + shortestAngleDeg(toHeading - this.flightHeadingFrom) * s,
      );
      targetHeadingDeg = wrap360(baseHeading + shortestAngleDeg(camYawDeg));
    } else {
      targetHeadingDeg = getDockedHeading(this.destination);
    }

    if (!this.hasInitializedHeading || this.motionQuery.matches || dt <= 0) {
      this.currentHeadingDeg = targetHeadingDeg;
      this.hasInitializedHeading = true;
    } else {
      const hk = 1 - Math.exp(-dt * 18);
      this.currentHeadingDeg = wrap360(
        this.currentHeadingDeg + shortestAngleDeg(targetHeadingDeg - this.currentHeadingDeg) * hk,
      );
    }
    const headingDeg = this.currentHeadingDeg;

    const bearings: HudBearing[] = BEARING_META.map(meta => {
      const idx = sceneIndex[meta.key];
      let offsetDeg: number;
      if (!flying) {
        offsetDeg = DOCK_BEARING_OFFSETS[this.destination][meta.key];
      } else {
        const startOff = DOCK_BEARING_OFFSETS[this.routeFrom][meta.key];
        const endOff = DOCK_BEARING_OFFSETS[this.routeTo][meta.key];
        if (idx === this.routeTo) {
          const w = this.worlds[idx];
          const worldAz = THREE.MathUtils.radToDeg(
            Math.atan2(w.x - this.camera.position.x, -(w.z - this.camera.position.z)),
          );
          const camRel = shortestAngleDeg(worldAz - camYawDeg);
          offsetDeg =
            lerp(startOff, 0, smootherstep(s, 0, 0.62)) +
            clamp(camRel * 0.12, -7, 7) * Math.sin(Math.PI * s);
        } else if (idx === this.routeFrom) {
          offsetDeg = lerp(0, endOff, smootherstep(s, 0.38, 1));
        } else if (this.routeFrom === 3 || this.routeTo === 3) {
          offsetDeg = lerp(startOff, endOff, s);
        } else {
          // Sweep the non-endpoint planet around the rear hemisphere so it never collides with target chevron
          const backDelta = startOff < 0 ? (endOff - 360) - startOff : (endOff + 360) - startOff;
          offsetDeg = startOff + backDelta * s;
        }
      }
      return {
        key: meta.key,
        name: meta.name,
        glyph: meta.glyph,
        color: meta.color,
        bearingDeg: wrap360(headingDeg + offsetDeg),
      };
    });

    let lockedPlanet: HudLockedPlanet | null = null;
    if (!flying && !this.dragInteractiveBlocked) {
      let lockedIndex: SceneIndex | null = null;
      if (this.logicalWorld === 'earth' && this.destination === 0 && this.lastHoverEarth && !this.draggingEarth) {
        lockedIndex = 0;
      } else if (this.logicalWorld === 'mars' && this.destination === 1 && this.lastHoverMars) {
        lockedIndex = 1;
      } else if (this.logicalWorld === 'uranus' && this.destination === 2 && this.lastHoverUranus && !this.uranusPointer) {
        lockedIndex = 2;
      } else if (this.logicalWorld === 'moon' && this.destination === 3 && this.lastHoverMoon && !this.moonPointer) {
        lockedIndex = 3;
      } else if (this.destination === 4 && this.hoveringSaturn) {
        lockedIndex = 4;
      }

      if (lockedIndex !== null) {
        const world = this.worlds[lockedIndex];
        this.camera.updateMatrixWorld();
        this.tempLockCenter.set(world.x, world.y, world.z);
        this.camera.getWorldDirection(this.tempCamForward);
        this.tempLockOffset.copy(this.tempLockCenter).sub(this.camera.position);
        const depth = this.tempLockOffset.dot(this.tempCamForward);
        this.tempLockCenter.project(this.camera);
        const focalLength =
          window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
        const x = ((this.tempLockCenter.x + 1) * window.innerWidth) / 2;
        const y = ((1 - this.tempLockCenter.y) * window.innerHeight) / 2;
        const radiusPx = (world.radius * focalLength) / Math.max(depth, 0.1);
        if (depth > 0 && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(radiusPx)) {
          lockedPlanet = {
            key: world.key,
            x,
            y,
            radiusPx,
          };
        }
      }
    }

    this.callbacks.onTelemetry?.({
      flying,
      marsBlend,
      uranusBlend,
      moonBlend,
      saturnBlend,
      ringElevation: this.saturn?.elevation ?? 18,
      spacePan,
      flightVelocity,
      marsVelocity,
      railPosition: this.railPosition,
      au,
      plateOpacity,
      solarHour: activeHour,
      solarMode: this.solarMode,
      facingLongitude,
      subsolarLongitude,
      facingPhase,
      warpFactor,
      speedNorm,
      rollDeg,
      deltaAu,
      etaSec,
      headingDeg,
      bearings,
      lockedPlanet,
    });

    if (this.sky) {
      const sky = this.sky.material.uniforms;
      if (!this.motionQuery.matches) {
        sky.clock.value += dt;
        if (!compact && !this.coarsePointerQuery.matches && dt > 0.0001) {
          const safeDt = Math.max(dt, 1 / 240);
          const rawVx = (this.skyCursor.x - this.skyPrevCursor.x) / safeDt;
          const rawVy = (this.skyCursor.y - this.skyPrevCursor.y) / safeDt;
          const rawSpeed = Math.hypot(rawVx, rawVy);
          const maxVel = 1.6;
          const scale = rawSpeed > maxVel ? maxVel / rawSpeed : 1;
          const alpha = 1 - Math.exp(-dt * 12);
          this.skyCursorVel.x += (rawVx * scale - this.skyCursorVel.x) * alpha;
          this.skyCursorVel.y += (rawVy * scale - this.skyCursorVel.y) * alpha;
          if (this.skyCursorVel.lengthSq() < 1e-6) this.skyCursorVel.set(0, 0);
        } else if (compact || this.coarsePointerQuery.matches) {
          this.skyCursorVel.set(0, 0);
        }
        this.skyPrevCursor.copy(this.skyCursor);
      } else {
        this.skyCursorVel.set(0, 0);
        this.skyPrevCursor.copy(this.skyCursor);
      }
      sky.aspect.value = aspect;
      sky.cursor.value.copy(this.skyCursor);
      sky.pan.value = spacePan;
      sky.surge.value = warpFactor;
      sky.tint.value.set(marsBlend, uranusBlend, moonBlend, saturnBlend);
      if (sky.uDetail) sky.uDetail.value = compact ? 0.65 : 1.0;
      if (sky.uCursorVel) sky.uCursorVel.value.copy(this.skyCursorVel);
      if (!this.motionQuery.matches) advanceNebula(sky, dt, this.nebulaSpeed);
      if (this.orbiterSunLight) {
        this.orbiterSunLight.position.copy(this.ringSunDirection).multiplyScalar(6);
      }
      if (this.orbiter) {
        const angle = sky.clock.value * .038 + .08;
        const radius = 1.28 * this.worldGroups[0].scale.x;
        const along = radius * Math.sin(angle);
        const inclination = .50;
        this.orbiter.position.set(home.x - radius * Math.cos(angle), home.y + Math.sin(inclination) * along,
          home.z + Math.cos(inclination) * along);
        this.orbiter.rotation.set(.27, angle * .8, -.24 + .08 * Math.sin(angle));
        this.orbiter.scale.setScalar((compact ? .052 : .078) * this.worldGroups[0].scale.x);
      }
    }
    if (this.survey) {
      const fade = (1 - smoothstep(this.surveyZoom, 0, .23)) * (1 - this.detailPosition) * (flying ? smoothstep(moonBlend, .98, 1) : Number(atMoon));
      this.survey.group.visible = fade > .01;
      if (this.survey.group.visible) {
        this.survey.update(this.lunarTime, this.globes[3], this.worldGroups[0], this.camera,
          this.moonLightUniform.value, animateLuna && fade > .99, fade);
      }
    }
    if (!this.surveyScene?.coversOrbit(this.surveyZoom)) this.renderer.render(this.scene, this.camera);
    this.surveyScene?.render(this.renderer, aspect, this.surveyZoom, dt, this.motionQuery.matches);
    if (nearRing > 0 && !flying) {
      if (this.plot && nearRing >= .95) this.telemetryScene ??= new SaturnTelemetryScene();
      this.telemetryScene?.render(this.renderer, this.plot, dt, this.motionQuery.matches, !!this.plot && this.detailMode && nearRing >= .95);
    } else if (this.telemetryScene) {
      this.telemetryScene.dispose();
      this.telemetryScene = undefined;
    }
  }

  private updateUranusDetailMotion(dt: number, docked: boolean, compact: boolean): void {
    if (!docked || this.motionQuery.matches) {
      this.detailDrift.set(0, 0);
      this.uranusRimGain.value = 1;
      return;
    }

    const active = this.detailMode && !this.dragInteractiveBlocked;
    if (active) this.detailBreathElapsed = (this.detailBreathElapsed + dt) % 16;
    const pulse = Math.sin(this.detailBreathElapsed * Math.PI / 8);
    this.uranusRimGain.value = 1 + 0.24 * pulse * this.detailPosition;

    const response = 1 - Math.exp(-dt * 6);
    const trackPointer = active && !compact;
    this.detailDrift.x = lerp(this.detailDrift.x, trackPointer ? this.detailPointer.x : 0, response);
    this.detailDrift.y = lerp(this.detailDrift.y, trackPointer ? this.detailPointer.y : 0, response);
  }

  private updateUranusChapters(dt: number, visible: boolean): void {
    this.ringTimelineStrength.value = Number(visible);
    if (!visible) {
      if (this.chapterViewport) this.callbacks.onUranusChapters?.(null);
      this.chapterViewport = '';
      return;
    }
    const response = dt > 0 && !this.motionQuery.matches ? 1 - Math.exp(-dt * 10) : 1;
    this.chapterAngle = lerp(this.chapterAngle, this.targetChapterAngle, response);
    this.ringTimelineDirection.set(Math.cos(this.chapterAngle), Math.sin(this.chapterAngle));

    const rings = this.uranusRings;
    const viewport = `${window.innerWidth}x${window.innerHeight}`;
    const sameProjection = this.chapterViewport === viewport &&
      this.chapterCameraPosition.distanceToSquared(this.camera.position) < 0.00000016;
    if (!rings || sameProjection || !this.callbacks.onUranusChapters) return;
    this.chapterViewport = viewport;
    this.chapterCameraPosition.copy(this.camera.position);
    this.camera.updateMatrixWorld();
    const project = (x: number, y: number, z: number) => {
      rings.localToWorld(this.chapterPoint.set(x, y, z)).project(this.camera);
      return {
        x: (this.chapterPoint.x + 1) * window.innerWidth / 2,
        y: (1 - this.chapterPoint.y) * window.innerHeight / 2,
      };
    };
    this.callbacks.onUranusChapters({
      center: project(0, 0, 0),
      pole: project(0, 0, 1),
      points: uranusChapterAngles.map(angle =>
        project(Math.cos(angle) * URANUS_CHAPTER_RADIUS, Math.sin(angle) * URANUS_CHAPTER_RADIUS, 0)),
    });
  }

  private updateUranusMoons(projectLabels: boolean): void {
    for (const moon of this.uranusMoons) {
      const angle = moon.phase + this.satelliteElapsed * 0.045;
      moon.mesh.position
        .set(Math.cos(angle) * moon.radius, Math.sin(angle) * moon.radius, 0)
        .applyQuaternion(this.uranusMoonOrbitQuat);
      // Gather the moons into a slow, shallow arc between the limb and the index.
      if (this.detailPosition > 0) {
        const dock = moon.dock + .074 * Math.sin(angle * 2);
        this.satellitePoint.set(1.22 * Math.cos(dock), 1.22 * Math.sin(dock), 0);
        moon.mesh.position.lerp(this.satellitePoint, this.detailPosition);
      }
      moon.mesh.rotation.y = angle;
    }
    if (!projectLabels || !this.callbacks.onUranusSatellites) return;

    const world = this.worlds[2];
    this.camera.updateMatrixWorld();
    this.uranusOffset.set(world.x, world.y, world.z).sub(this.camera.position);
    this.uranusScreenCenter.set(world.x, world.y, world.z).project(this.camera);
    const centerPx = (this.uranusScreenCenter.x + 1) * window.innerWidth / 2;
    const focalLength = window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    const points = this.uranusMoons.map(({ mesh }) => {
      mesh.getWorldPosition(this.satellitePoint);
      const depth = this.camera.position.z - this.satellitePoint.z;
      const moonRadius = mesh.scale.x * world.radius;
      const distance = this.satelliteRay.subVectors(this.satellitePoint, this.camera.position).length();
      const closest = this.uranusOffset.dot(this.satelliteRay.divideScalar(distance));
      // The render depth handles the eclipse. Labels follow only visible bodies.
      const occulted = closest > 0 && closest < distance &&
        this.uranusOffset.lengthSq() - closest * closest < (world.radius - moonRadius * 0.4) ** 2;
      const { x, y, z } = this.satellitePoint.project(this.camera);
      const px = (x + 1) * window.innerWidth / 2;
      const py = (1 - y) * window.innerHeight / 2;
      const diameter = depth > 0 ? 2 * moonRadius * focalLength / depth : 0;
      const margin = Math.max(14, diameter / 2);
      const naturalSide: 'left' | 'right' = px >= centerPx ? 'right' : 'left';
      const side: 'left' | 'right' =
        naturalSide === 'right' && px > window.innerWidth - 140
          ? 'left'
          : naturalSide === 'left' && px < 220
            ? 'right'
            : naturalSide;
      return {
        x: px,
        y: py,
        diameter,
        side,
        visible: depth > 0 && !occulted && z > -1 && z < 1 &&
          px > (this.detailMode ? margin : 140) && px < window.innerWidth - margin && py > 56 && py < window.innerHeight - margin,
      };
    });
    this.callbacks.onUranusSatellites(points);
  }

  private updateMoonBeacons(visible: boolean): void {
    if (!this.callbacks.onMoonBeacons) return;
    const globe = this.globes[3];
    if (!visible || !globe) {
      if (this.lastMoonBeaconsSent) {
        this.lastMoonBeaconsSent = false;
        this.callbacks.onMoonBeacons([]);
      }
      return;
    }

    const world = this.worlds[3];
    this.camera.updateMatrixWorld();
    globe.updateWorldMatrix(true, false);
    this.moonNormalMatrix.getNormalMatrix(globe.matrixWorld);
    this.moonScreenCenter.set(world.x, world.y, world.z).project(this.camera);
    const centerPx = ((this.moonScreenCenter.x + 1) * window.innerWidth) / 2;

    const points: MoonBeaconPoint[] = LUNAR_BEACON_LOCAL.map(({ id, dir }) => {
      this.moonBeaconWorld.copy(dir).multiplyScalar(1.008).applyMatrix4(globe.matrixWorld);
      this.moonBeaconNormal.copy(dir).applyMatrix3(this.moonNormalMatrix).normalize();
      this.moonBeaconCamDir.subVectors(this.camera.position, this.moonBeaconWorld).normalize();
      const facing = this.moonBeaconNormal.dot(this.moonBeaconCamDir);
      const opacity = smoothstep(facing, 0.14, 0.42);

      const projected = this.moonBeaconWorld.project(this.camera);
      const px = ((projected.x + 1) * window.innerWidth) / 2;
      const py = ((1 - projected.y) * window.innerHeight) / 2;

      const naturalSide: 'left' | 'right' = px >= centerPx ? 'right' : 'left';
      const side: 'left' | 'right' =
        naturalSide === 'right' && px > window.innerWidth - 230
          ? 'left'
          : naturalSide === 'left' && px < 440
            ? 'right'
            : naturalSide;

      const onScreen =
        opacity > 0.02 &&
        projected.z > -1 &&
        projected.z < 1 &&
        px > 180 &&
        px < window.innerWidth - 24 &&
        py > 68 &&
        py < window.innerHeight - 96;

      return {
        id,
        x: px,
        y: py,
        side,
        visible: onScreen,
        opacity,
      };
    });

    this.lastMoonBeaconsSent = true;
    this.callbacks.onMoonBeacons(points);
  }

  dispose(): void {
    this.disposed = true;
    this.clearMarsRetryTimer();
    const idleWindow = window as Window & { cancelIdleCallback?: (id: number) => void };
    if (this.earth4kIdleHandle !== null && typeof idleWindow.cancelIdleCallback === 'function') {
      idleWindow.cancelIdleCallback(this.earth4kIdleHandle);
      this.earth4kIdleHandle = null;
    }
    if (this.earth4kTimeoutHandle !== null) {
      window.clearTimeout(this.earth4kTimeoutHandle);
      this.earth4kTimeoutHandle = null;
    }
    this.motionQuery.removeEventListener('change', this.handleMotionChange);
    this.renderer?.setAnimationLoop(null);
    this.surveyScene?.dispose();
    this.surveyScene = undefined;
    this.marsOutpost?.dispose();
    this.telemetryScene?.dispose();
    this.telemetryScene = undefined;
    this.saturn?.dispose();
    this.saturn = undefined;
    this.renderer?.dispose();
    this.renderer = null;
    if (this.moonUpgradeTimer !== null) window.clearTimeout(this.moonUpgradeTimer);
    this.earth4kQueue.splice(0).forEach(({ texture }) => texture.dispose());
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
