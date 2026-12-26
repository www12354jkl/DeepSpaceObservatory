import * as THREE from 'three';
import type { MarsScreenStationId, MarsTargetId } from '@/data/marsProjects';
import {
  MARS_MODEL_IDS,
  PAD_DECK_Y,
  collectModelResources,
  disposeObjectResources,
  loadMarsStationModel,
  loadMarsTerrainModel,
  shouldUseProceduralMarsModels,
} from './marsModels';
import {
  createMarsSkyDome,
  enhanceBasaltRockMaterial,
  enhanceEscarpmentMaterial,
  enhanceMarsTerrainMaterial,
  type MarsSkyDome,
} from './shaders/marsSurfaceShaders';

interface ScreenPoint {
  x: number;
  y: number;
}

export interface MarsTargetPoint extends ScreenPoint {
  id: MarsTargetId;
}

export interface MarsTerminalQuad {
  tl: ScreenPoint;
  tr: ScreenPoint;
  br: ScreenPoint;
  bl: ScreenPoint;
}

export interface MarsOutpostProjection {
  targets: MarsTargetPoint[];
  screenQuad: MarsTerminalQuad;
  quadStation: MarsScreenStationId;
  quadValid: boolean;
}

export interface MarsOutpostSceneOptions {
  onModelLoaded?: () => void;
}

interface StationScreenRig {
  corners: Record<keyof MarsTerminalQuad, THREE.Vector3>;
  center: THREE.Vector3;
  screenWidth: number;
  camOffsetX: number;
  camOffsetY: number;
  camDistanceMul: number;
  minDistance: number;
  lookOffsetX: number;
  lookOffsetY: number;
  lookOffsetZ: number;
}

interface StationObstacle {
  id: MarsScreenStationId;
  box: THREE.Box3;
}

const WIND_VEILS = [
  { depth: 7.4, speed: 0.046, phase: 0.16, width: 12.5, height: 2.0, opacity: 0.085, tint: '#de9a7c' },
  { depth: 0.4, speed: 0.038, phase: 0.49, width: 15.5, height: 2.5, opacity: 0.075, tint: '#d48b70' },
  { depth: -7.2, speed: 0.031, phase: 0.78, width: 18.2, height: 3.0, opacity: 0.068, tint: '#c98269' },
  { depth: -15.5, speed: 0.024, phase: 0.31, width: 21.0, height: 3.4, opacity: 0.058, tint: '#bf7c68' },
] as const;

const STATION_FOOTPRINTS: readonly { x: number; z: number; clearance: number }[] = [
  { x: -6.1, z: 5.2, clearance: 2.4 },
  { x: -4.5, z: -6.8, clearance: 3.3 },
  { x: 0.9, z: -2.6, clearance: 2.9 },
  { x: 6.3, z: -6.3, clearance: 3.2 },
  { x: 13.5, z: -13.8, clearance: 3.9 },
];

interface DustMote {
  x: number;
  baseY: number;
  z: number;
  speed: number;
  bobAmp: number;
  bobFreq: number;
  phase: number;
}

interface GlowAccent {
  sprite: THREE.Sprite;
  baseOpacity: number;
  hoverBoost: number;
  baseScale: number;
  hoverScale: number;
  pulseAmp: number;
  pulseSpeed: number;
  phase: number;
  station: MarsTargetId;
}

interface SignalPulseRing {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  offset: number;
}

interface EmissiveMatEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissiveIntensity: number;
}

interface DishBarNode {
  node: THREE.Object3D;
  baseScaleY: number;
}

interface StationRigRefs {
  id: MarsTargetId;
  group: THREE.Group;
  proceduralGroup: THREE.Group;
  modelGroup: THREE.Group | null;
}

const OBSTACLE_PADDING: Record<MarsScreenStationId, { padXZ: number; padTop: number }> = {
  terminal: { padXZ: 0.75, padTop: 0.6 },
  pulseim: { padXZ: 0.9, padTop: 0.75 },
  onegate: { padXZ: 1.05, padTop: 0.95 },
  complianceagent: { padXZ: 0.9, padTop: 0.75 },
};

const GLASS_MAT_RE = /glass/i;
const INDICATOR_MAT_RE = /^(mint|amber|gold|cyan|orange_beacon)/i;
const ANIM_LEAF_NODE_RE = /^anim_(terminal_scan|terminal_line_\d+|dish_bar_\d+|relay_bar_\d+|lab_bar_\d+|lab_beacon|shuttle_thruster)$/;

const ROCK_PROTOTYPE_NAMES = [
  'rock_ventifact',
  'rock_slab',
  'rock_outcrop',
  'rock_boulder',
  'rock_cluster',
] as const;

const HERO_BOULDER_PLACEMENTS: readonly {
  x: number;
  z: number;
  scale: number;
  yScale: number;
  rotY: number;
  proto: (typeof ROCK_PROTOTYPE_NAMES)[number];
  tint: string;
}[] = [
  { x: -10.8, z: 7.6, scale: 0.92, yScale: 0.92, rotY: 0.84, proto: 'rock_ventifact', tint: '#8d5345' },
  { x: -13.8, z: -1.6, scale: 1.38, yScale: 0.95, rotY: 2.15, proto: 'rock_outcrop', tint: '#7f493e' },
  { x: -15.6, z: -15.4, scale: 1.72, yScale: 0.96, rotY: 1.12, proto: 'rock_boulder', tint: '#74423b' },
  { x: 11.8, z: 3.8, scale: 1.04, yScale: 0.9, rotY: -0.68, proto: 'rock_boulder', tint: '#874f42' },
  { x: 13.6, z: -3.2, scale: 1.32, yScale: 0.94, rotY: 2.74, proto: 'rock_outcrop', tint: '#7c473c' },
  { x: 19.4, z: -15.8, scale: 1.66, yScale: 0.96, rotY: -1.92, proto: 'rock_boulder', tint: '#714039' },
];

const SOLAR_RACK_FOOTPRINT = { x: -10.6, z: -9.8, clearance: 4.5 };

export class MarsOutpostScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.2, 220);
  private readonly sunDir = new THREE.Vector3(-0.76, 0.245, -0.60).normalize();
  private readonly skyDome: MarsSkyDome;
  private readonly anchors = new Map<MarsTargetId, THREE.Vector3>();
  private readonly projection = new THREE.Vector3();
  private readonly stationScreens: Record<MarsScreenStationId, StationScreenRig>;
  private readonly stationObstacles: StationObstacle[] = [];
  private readonly nextCamPos = new THREE.Vector3();
  private readonly nextLookAt = new THREE.Vector3();
  private readonly lastCamPos = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
  private readonly lastLookAt = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
  private readonly focusPosePos = new THREE.Vector3();
  private readonly focusPoseLook = new THREE.Vector3();
  private readonly panStartPos = new THREE.Vector3();
  private readonly panStartLook = new THREE.Vector3();
  private readonly panEndPos = new THREE.Vector3();
  private readonly panEndLook = new THREE.Vector3();
  private readonly tmpCamPos = new THREE.Vector3();
  private readonly tmpLookAt = new THREE.Vector3();

  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private readonly modelAbort = new AbortController();
  private disposed = false;
  private readonly onModelLoaded?: () => void;
  private readonly stations = new Map<MarsTargetId, StationRigRefs>();
  private readonly proceduralCliffsGroup = new THREE.Group();
  private readonly proceduralRocksGroup = new THREE.Group();
  private glbCliffsGroup: THREE.Group | null = null;
  private glbRocksGroup: THREE.Group | null = null;
  private readonly roadSamples: THREE.Vector3[];
  private readonly signalRingObjects = new Set<THREE.Object3D>();
  private signalRingBaseY = 1.06;

  private readonly regolithBumpTexture: THREE.CanvasTexture;
  private readonly regolithRoughnessTexture: THREE.CanvasTexture;
  private readonly contactAoTexture: THREE.CanvasTexture;
  private readonly dustVeilTexture: THREE.CanvasTexture;
  private readonly glowTexture: THREE.CanvasTexture;

  private readonly padSurface: THREE.MeshStandardMaterial;
  private readonly padInner: THREE.MeshStandardMaterial;
  private readonly padStripe: THREE.MeshStandardMaterial;
  private readonly padStudMat: THREE.MeshStandardMaterial;
  private readonly contactAoMat: THREE.MeshBasicMaterial;

  private dishAzimuth: THREE.Object3D = new THREE.Group();
  private dishBarNodes: DishBarNode[] = [];
  private dishBarMats: EmissiveMatEntry[] = [];
  private relayLightMats: THREE.MeshStandardMaterial[] = [];
  private terminalLineMats: EmissiveMatEntry[] = [];
  private terminalScanMats: EmissiveMatEntry[] = [];
  private terminalScanNode: THREE.Object3D;
  private terminalScanBaseX = -0.24;
  private labBarMats: THREE.MeshStandardMaterial[] = [];
  private labBeaconMats: THREE.MeshStandardMaterial[] = [];
  private shuttleThrusterMats: THREE.MeshStandardMaterial[] = [];
  private readonly signalRings: SignalPulseRing[] = [];
  private readonly glowAccents: GlowAccent[] = [];

  private readonly terminalScreenGlow: THREE.Sprite;
  private readonly dishScreenGlow: THREE.Sprite;
  private readonly dishHornGlow: THREE.Sprite;
  private readonly relayScreenGlow: THREE.Sprite;
  private readonly relayBeaconGlow: THREE.Sprite;
  private readonly labBeaconGlow: THREE.Sprite;
  private readonly labScreenGlow: THREE.Sprite;
  private readonly labAirlockGlow: THREE.Sprite;
  private readonly shuttleNavLeftGlow: THREE.Sprite;
  private readonly shuttleNavRightGlow: THREE.Sprite;
  private readonly shuttleThrusterGlow: THREE.Sprite;

  private readonly windDust: THREE.Sprite[];
  private readonly touchdownDust: THREE.Sprite[];
  private readonly dustMotes: DustMote[] = [];
  private readonly dustMotesPositions: Float32Array;
  private readonly dustMotesGeometry: THREE.BufferGeometry;
  private readonly dustMotesMaterial: THREE.PointsMaterial;
  private readonly dustMotesPoints: THREE.Points;

  private windTime = 0;
  private dishTime = 0;
  private signalTime = 0;
  private relayTime = 0;
  private touchdownTime = 0;

  private hoveredStation: MarsTargetId | null = null;
  private readonly hoverWeights: Record<MarsTargetId, number> = {
    terminal: 0,
    pulseim: 0,
    onegate: 0,
    complianceagent: 0,
    shuttle: 0,
  };
  private targetPointerX = 0;
  private targetPointerY = 0;
  private smoothPointerX = 0;
  private smoothPointerY = 0;
  private focusStation: MarsScreenStationId = 'terminal';
  private focusProgress = 0;
  private panActive = false;
  private panElapsed = 0;
  private panDuration = 0.45;
  private panLift = 0;
  private panPullback = 0;
  private lastProjectedStation: MarsScreenStationId | null = null;
  private projectionDirty = true;

  private lastFov = -1;
  private width = 0;
  private height = 0;

  constructor(options: MarsOutpostSceneOptions = {}) {
    this.onModelLoaded = options.onModelLoaded;
    const fogColor = new THREE.Color('#966253');
    this.scene.fog = new THREE.FogExp2(fogColor, 0.0148);
    // Single source of truth for sky dome sun halo, Phobos phase, PMREM reflections, and directional sunlight shadows.
    this.skyDome = createMarsSkyDome(this.sunDir, fogColor);
    this.scene.add(this.skyDome.mesh);

    this.regolithBumpTexture = this.trackTexture(this.makeRegolithBumpTexture());
    this.regolithRoughnessTexture = this.trackTexture(this.makeRegolithRoughnessTexture());
    this.contactAoTexture = this.trackTexture(this.makeContactAoTexture());
    this.dustVeilTexture = this.trackTexture(this.makeDustVeilTexture());
    this.glowTexture = this.trackTexture(this.makeGlowTexture());

    // Martian twilight 3-point rig: cool indigo zenith + unified western sunset key + front-right sky bounce fill
    const hemi = new THREE.HemisphereLight('#c8d4f4', '#7a4538', 1.28);
    this.scene.add(hemi);

    const sunTarget = new THREE.Vector3(2.2, 0, -4.2);
    const sun = new THREE.DirectionalLight('#ffc099', 2.55);
    sun.position.copy(sunTarget).addScaledVector(this.sunDir, 34);
    sun.target.position.copy(sunTarget);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 76;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.028;
    sun.shadow.radius = 2.6;
    this.scene.add(sun);
    this.scene.add(sun.target);

    // Subtle cool twilight fill from the front-right so south-facing station bays keep crisp metallic detail
    const skyFill = new THREE.DirectionalLight('#9eb6f4', 0.88);
    skyFill.position.set(16, 11, 18);
    this.scene.add(skyFill);

    // Curated PBR aerospace & regolith materials
    this.padSurface = this.standardMaterial('#6f483e', { roughness: 0.88, metalness: 0.08 });
    this.padInner = this.standardMaterial('#523734', { roughness: 0.8, metalness: 0.16 });
    this.padStripe = this.standardMaterial('#b3886c', { roughness: 0.56, metalness: 0.28 });
    this.padStudMat = this.standardMaterial('#3c3740', { roughness: 0.5, metalness: 0.45 });
    this.contactAoMat = this.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: this.contactAoTexture,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );

    const titanium = this.standardMaterial('#747b87', { roughness: 0.36, metalness: 0.68 });
    const ivory = this.standardMaterial('#b3a494', { roughness: 0.64, metalness: 0.08 });
    const frame = this.standardMaterial('#34323c', { roughness: 0.48, metalness: 0.52 });
    const copper = this.standardMaterial('#9f6d52', { roughness: 0.34, metalness: 0.76 });
    const glass = this.standardMaterial('#14232a', {
      roughness: 0.13,
      metalness: 0.22,
      emissive: '#0c262d',
      emissiveIntensity: 0.45,
    });
    const amber = this.standardMaterial('#9c5b32', {
      roughness: 0.26,
      metalness: 0.12,
      emissive: '#ffaa58',
      emissiveIntensity: 1.32,
    });
    const gold = this.standardMaterial('#9c8236', {
      roughness: 0.24,
      metalness: 0.12,
      emissive: '#f4d068',
      emissiveIntensity: 1.24,
    });
    const mint = this.standardMaterial('#3c8f7a', {
      roughness: 0.24,
      metalness: 0.12,
      emissive: '#7ee8c8',
      emissiveIntensity: 1.26,
    });
    const cyan = this.standardMaterial('#3e8591', {
      roughness: 0.24,
      metalness: 0.12,
      emissive: '#7ee8f2',
      emissiveIntensity: 1.24,
    });
    const dishMetal = this.standardMaterial('#d2b69f', {
      roughness: 0.3,
      metalness: 0.76,
      side: THREE.DoubleSide,
    });

    this.proceduralCliffsGroup.name = 'procedural_mars_cliffs';
    this.proceduralRocksGroup.name = 'procedural_mars_rocks';
    this.scene.add(this.proceduralCliffsGroup);
    this.scene.add(this.proceduralRocksGroup);

    this.buildTerrain();
    const route = this.addWheelTracks();
    this.roadSamples = route.getSpacedPoints(90);
    this.scatterBasalt(this.roadSamples);
    this.addOutpostCables(frame, copper);

    // 1. Terminal — CH-00 Field terminal (P31 mint phosphor)
    const terminal = this.place('terminal', -6.1, 5.2, 1.32);
    this.pad(terminal, 1.44, 8, '#7ee8c8');
    this.contactAo(terminal, 1.18, 0.085, 0.46);
    const terminalProc = this.createProceduralGroup('terminal', terminal);
    this.box(terminalProc, frame, [1.42, 0.16, 0.98], [0, 0.16, 0]);
    this.box(terminalProc, titanium, [1.08, 0.88, 0.68], [0, 0.66, -0.04]);
    for (const side of [-1, 1]) {
      this.box(terminalProc, frame, [0.065, 0.72, 0.56], [side * 0.57, 0.64, -0.04]);
    }
    this.box(terminalProc, frame, [0.68, 0.44, 0.16], [0, 0.58, -0.42]);
    // Power & data cable conduit from pedestal rear into pad junction box
    this.box(terminalProc, frame, [0.22, 0.1, 0.2], [0.46, 0.13, -0.68]);
    const conduitCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.24, 0.58, -0.46),
      new THREE.Vector3(0.36, 0.38, -0.58),
      new THREE.Vector3(0.45, 0.17, -0.66),
    ]);
    this.mesh(terminalProc, new THREE.TubeGeometry(conduitCurve, 12, 0.032, 7, false), copper, [0, 0, 0]);
    // Compact side weather telemetry mast
    this.mesh(terminalProc, new THREE.CylinderGeometry(0.016, 0.024, 1.12, 8), titanium, [-0.88, 0.64, -0.34]);
    this.box(terminalProc, frame, [0.16, 0.022, 0.022], [-0.88, 1.12, -0.34]);
    this.mesh(terminalProc, new THREE.SphereGeometry(0.032, 8, 6), mint, [-0.88, 1.22, -0.34], false);

    const consoleGroup = new THREE.Group();
    consoleGroup.position.set(0, 1.3, 0.08);
    consoleGroup.rotation.x = -0.38;
    terminalProc.add(consoleGroup);
    this.box(consoleGroup, ivory, [1.56, 0.7, 0.2], [0, 0, 0]);
    // Armored anti-glare visor hood (brow + side cheek shields)
    this.box(consoleGroup, titanium, [1.6, 0.055, 0.34], [0, 0.355, 0.09]);
    for (const side of [-1, 1]) {
      this.box(consoleGroup, titanium, [0.055, 0.56, 0.26], [side * 0.775, 0.09, 0.06]);
    }
    this.box(consoleGroup, glass, [1.26, 0.46, 0.022], [0, 0.02, 0.105], false);
    // Front face of the glass in the tilted console's local coordinate system.
    terminal.updateMatrixWorld(true);
    const terminalCorners: Record<keyof MarsTerminalQuad, THREE.Vector3> = {
      tl: consoleGroup.localToWorld(new THREE.Vector3(-0.63, 0.25, 0.116)),
      tr: consoleGroup.localToWorld(new THREE.Vector3(0.63, 0.25, 0.116)),
      br: consoleGroup.localToWorld(new THREE.Vector3(0.63, -0.21, 0.116)),
      bl: consoleGroup.localToWorld(new THREE.Vector3(-0.63, -0.21, 0.116)),
    };
    const terminalCenter = consoleGroup.localToWorld(new THREE.Vector3(0, 0.02, 0.116));
    const terminalLineMat = this.trackMaterial(mint.clone());
    this.terminalLineMats.push({
      mat: terminalLineMat,
      baseColor: terminalLineMat.color.clone(),
      baseEmissiveIntensity: 1.24,
    });
    this.box(consoleGroup, terminalLineMat, [0.64, 0.024, 0.02], [-0.18, 0.13, 0.12], false);
    this.box(consoleGroup, terminalLineMat, [0.46, 0.018, 0.02], [-0.27, 0.055, 0.12], false);
    this.box(consoleGroup, terminalLineMat, [0.54, 0.018, 0.02], [-0.23, -0.02, 0.12], false);
    const terminalScanMat = this.standardMaterial('#42a68d', {
      roughness: 0.2,
      metalness: 0.1,
      emissive: '#8cf2d5',
      emissiveIntensity: 1.5,
    });
    this.terminalScanMats.push({
      mat: terminalScanMat,
      baseColor: terminalScanMat.color.clone(),
      baseEmissiveIntensity: terminalScanMat.emissiveIntensity,
    });
    this.terminalScanNode = this.box(
      consoleGroup,
      terminalScanMat,
      [0.36, 0.02, 0.022],
      [-0.32, -0.095, 0.122],
      false,
    );
    this.box(consoleGroup, amber, [0.24, 0.024, 0.022], [0.38, -0.26, 0.109], false);
    this.terminalScreenGlow = this.addGlowAccent(consoleGroup, [0, 0.04, 0.22], '#7ee8c8', 0.25, 0.22, 1.35, 0.22, 0.03, 1.6, 0.4, 'terminal');

    // Sliding access door, louvred heat sink and paired protective rails.
    this.box(terminalProc, frame, [0.84, 0.59, 0.05], [0, 0.62, 0.31]);
    this.box(terminalProc, ivory, [0.76, 0.51, 0.04], [0, 0.62, 0.35]);
    for (let i = 0; i < 5; i++) {
      this.box(terminalProc, frame, [0.48, 0.027, 0.028], [-0.05, 0.46 + i * 0.057, 0.375]);
    }
    this.box(terminalProc, copper, [0.65, 0.06, 0.028], [0, 0.80, 0.375]);
    for (const side of [-1, 1]) {
      this.box(terminalProc, ivory, [0.065, 0.67, 0.105], [side * 0.49, 0.6, 0.32]);
      this.box(consoleGroup, frame, [0.32, 0.055, 0.025], [side * 0.39, 0.29, 0.105]);
      this.box(consoleGroup, titanium, [0.08, 0.095, 0.08], [side * 0.68, -0.29, 0.1]);
    }

    // 2. PulseIM — CH-01 Communications dish (P3 warm amber phosphor)
    const dish = this.place('pulseim', -4.5, -6.8, 3.0);
    this.pad(dish, 2.28, 24, '#ffb266');
    this.contactAo(dish, 1.96, 0.085, 0.5);
    const dishProc = this.createProceduralGroup('pulseim', dish);
    this.box(dishProc, frame, [2.84, 0.14, 2.0], [0, 0.15, 0.1]);
    this.box(dishProc, ivory, [2.74, 0.72, 1.9], [0, 0.54, 0.1]);
    this.box(dishProc, titanium, [2.8, 0.1, 1.96], [0, 0.93, 0.1]);

    // Centered armored front CRT monitor housing + sloped anti-glare visor + animated amber equalizer bars
    this.box(dishProc, frame, [1.34, 0.62, 0.075], [0, 0.56, 1.055]);
    this.box(dishProc, titanium, [1.38, 0.052, 0.24], [0, 0.875, 1.13]);
    for (const side of [-1, 1]) {
      this.box(dishProc, titanium, [0.045, 0.52, 0.16], [side * 0.67, 0.6, 1.11]);
      // Side recessed status / vent modules flanking the central monitor
      this.box(dishProc, frame, [0.4, 0.4, 0.04], [side * 0.99, 0.56, 1.055]);
      this.box(dishProc, titanium, [0.32, 0.12, 0.03], [side * 0.99, 0.67, 1.075]);
      this.box(dishProc, amber, [0.12, 0.032, 0.025], [side * 0.99, 0.53, 1.08], false);
      this.box(dishProc, copper, [0.28, 0.032, 0.022], [side * 0.99, 0.43, 1.075]);
    }
    this.box(dishProc, glass, [1.18, 0.5, 0.032], [0, 0.56, 1.08], false);
    const dishBarMat = this.standardMaterial('#b36c33', {
      roughness: 0.22,
      metalness: 0.1,
      emissive: '#ffb266',
      emissiveIntensity: 1.48,
    });
    this.dishBarMats.push({
      mat: dishBarMat,
      baseColor: dishBarMat.color.clone(),
      baseEmissiveIntensity: dishBarMat.emissiveIntensity,
    });
    for (let i = 0; i < 7; i++) {
      const bx = -0.36 + i * 0.12;
      const bar = this.box(dishProc, dishBarMat, [0.068, 0.24, 0.018], [bx, 0.56, 1.104], false);
      this.dishBarNodes.push({ node: bar, baseScaleY: 1 });
    }
    this.dishScreenGlow = this.addGlowAccent(dishProc, [0, 0.56, 1.24], '#ffb266', 0.34, 0.28, 1.52, 0.32, 0.04, 1.8, 0.7, 'pulseim');

    dish.updateMatrixWorld(true);
    const dishCorners: Record<keyof MarsTerminalQuad, THREE.Vector3> = {
      tl: dish.localToWorld(new THREE.Vector3(-0.59, 0.81, 1.096)),
      tr: dish.localToWorld(new THREE.Vector3(0.59, 0.81, 1.096)),
      br: dish.localToWorld(new THREE.Vector3(0.59, 0.31, 1.096)),
      bl: dish.localToWorld(new THREE.Vector3(-0.59, 0.31, 1.096)),
    };
    const dishCenter = dish.localToWorld(new THREE.Vector3(0, 0.56, 1.096));
    this.mesh(dishProc, new THREE.CylinderGeometry(0.24, 0.48, 1.66, 8), frame, [0, 1.74, 0]);
    this.mesh(dishProc, new THREE.CylinderGeometry(0.32, 0.35, 0.14, 12), copper, [0, 2.46, 0]);

    for (const side of [-1, 1]) {
      this.strut(dishProc, new THREE.Vector3(side * 0.85, 0.97, 0.23),
        new THREE.Vector3(side * 0.19, 2.15, 0.12), 0.045, 0.074, ivory);
      this.mesh(dishProc, new THREE.CylinderGeometry(0.13, 0.13, 0.14, 10), copper, [side * 0.85, 1, 0.23]);
      this.box(dishProc, frame, [0.095, 0.79, 2.02], [side * 1.26, 0.55, 0.1]);
    }
    const reflector = new THREE.Group();
    reflector.rotation.set(0.76, 0, -0.26);
    this.dishAzimuth.position.y = 2.54;
    this.dishAzimuth.add(reflector);
    dishProc.add(this.dishAzimuth);

    const profile = [
      [0, 0],
      [0.36, 0.04],
      [0.74, 0.16],
      [1.08, 0.34],
      [1.4, 0.62],
    ].map(([radius, depth]) => new THREE.Vector2(radius, depth));
    this.mesh(reflector, new THREE.LatheGeometry(profile, 28), dishMetal, [0, 0, 0]);

    const outerRim = this.mesh(reflector, new THREE.TorusGeometry(1.4, 0.038, 8, 32), titanium, [0, 0.62, 0]);
    outerRim.rotation.x = Math.PI / 2;
    // Concentric inner reflector ribs
    for (const [radius, height] of [[0.54, 0.095], [1.0, 0.3]] as const) {
      const rib = this.mesh(reflector, new THREE.TorusGeometry(radius, 0.017, 6, 28), copper, [0, height, 0], false);
      rib.rotation.x = Math.PI / 2;
    }
    // 4 radial dish reinforcement ribs cleanly hugging the inner parabola
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      this.strut(
        reflector,
        new THREE.Vector3(ca * 0.16, 0.02, sa * 0.16),
        new THREE.Vector3(ca * 0.86, 0.23, sa * 0.86),
        0.014,
        0.014,
        titanium,
        6,
        false,
      );
      this.strut(
        reflector,
        new THREE.Vector3(ca * 0.86, 0.23, sa * 0.86),
        new THREE.Vector3(ca * 1.37, 0.6, sa * 1.37),
        0.014,
        0.014,
        titanium,
        6,
        false,
      );
    }

    // Tripod feed horn struts converging cleanly on focal horn
    const focalPoint = new THREE.Vector3(0, 0.96, 0);
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3 + 0.35;
      const base = new THREE.Vector3(Math.cos(angle) * 0.96, 0.28, Math.sin(angle) * 0.96);
      this.strut(reflector, base, focalPoint, 0.02, 0.026, frame, 6, true);
    }
    this.mesh(reflector, new THREE.CylinderGeometry(0.075, 0.125, 0.18, 10), frame, [0, 0.89, 0]);
    this.mesh(reflector, new THREE.SphereGeometry(0.115, 12, 10), amber, [0, 0.98, 0], false);
    this.dishHornGlow = this.addGlowAccent(reflector, [0, 1.0, 0], '#ffaa63', 0.42, 0.4, 0.72, 0.36, 0.05, 2.0, 1.1, 'pulseim');

    // Animated expanding 3D radio signal rings when PulseIM is hovered
    for (let i = 0; i < 2; i++) {
      const ringGeo = new THREE.TorusGeometry(0.46, 0.015, 6, 32);
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = this.trackMaterial(
        new THREE.MeshBasicMaterial({
          color: '#ffc693',
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const ringMesh = this.mesh(reflector, ringGeo, ringMat, [0, 1.08, 0], false, false);
      ringMesh.visible = false;
      this.signalRingObjects.add(ringMesh);
      this.signalRings.push({ mesh: ringMesh, material: ringMat, offset: i * 0.5 });
    }

    // 3. OneGate — CH-02 Signal relay (P3 gold phosphor; focusHeight = 2.05 keeps caption above beacon tip)
    const relay = this.place('onegate', 0.9, -2.6, 2.05);
    this.pad(relay, 1.96, 8, '#f4d068');
    this.contactAo(relay, 1.58, 0.085, 0.48);
    const relayProc = this.createProceduralGroup('onegate', relay);
    this.box(relayProc, frame, [2.16, 0.42, 1.46], [0, 0.29, 0]);
    this.box(relayProc, titanium, [1.82, 1.24, 1.22], [0, 1.06, 0]);
    this.box(relayProc, ivory, [1.92, 0.12, 1.3], [0, 1.72, 0]);
    // Side thermal radiator fins on both flanks
    for (const side of [-1, 1]) {
      this.box(relayProc, copper, [0.06, 0.92, 0.14], [side * 0.94, 1.06, -0.24]);
      this.box(relayProc, copper, [0.06, 0.92, 0.14], [side * 0.94, 1.06, 0.24]);
      for (let fin = 0; fin < 4; fin++) {
        this.box(relayProc, frame, [0.16, 0.06, 0.86], [side * 0.99, 0.74 + fin * 0.22, 0]);
      }
    }
    // Recessed dark gateway display + visor + 3 sequentially pulsing gold bars
    this.box(relayProc, frame, [1.62, 0.78, 0.06], [0, 1.08, 0.61]);
    this.box(relayProc, titanium, [1.66, 0.052, 0.18], [0, 1.48, 0.67]);
    this.box(relayProc, glass, [1.48, 0.64, 0.04], [0, 1.08, 0.635], false);
    for (let index = 0; index < 3; index++) {
      const light = this.standardMaterial('#947c32', {
        roughness: 0.22,
        metalness: 0.12,
        emissive: '#f4d068',
        emissiveIntensity: 0.62,
      });
      this.relayLightMats.push(light);
      this.box(relayProc, light, [0.26, 0.064, 0.044], [0.44 - index * 0.44, 1.08, 0.665], false);
    }
    this.relayScreenGlow = this.addGlowAccent(relayProc, [0, 1.08, 0.78], '#f4d068', 0.26, 0.24, 1.2, 0.26, 0.04, 1.8, 0.3, 'onegate');
    relay.updateMatrixWorld(true);
    const relayCorners: Record<keyof MarsTerminalQuad, THREE.Vector3> = {
      tl: relay.localToWorld(new THREE.Vector3(-0.74, 1.4, 0.655)),
      tr: relay.localToWorld(new THREE.Vector3(0.74, 1.4, 0.655)),
      br: relay.localToWorld(new THREE.Vector3(0.74, 0.76, 0.655)),
      bl: relay.localToWorld(new THREE.Vector3(-0.74, 0.76, 0.655)),
    };
    const relayCenter = relay.localToWorld(new THREE.Vector3(0, 1.08, 0.655));
    // Tall mast + crossbars + elevated glowing gold beacon (center y=2.68, top y=2.76)
    this.mesh(relayProc, new THREE.CylinderGeometry(0.12, 0.15, 0.1, 8), frame, [0.62, 1.81, -0.28]);
    this.mesh(relayProc, new THREE.CylinderGeometry(0.036, 0.066, 0.86, 8), ivory, [0.62, 2.25, -0.28]);
    this.box(relayProc, titanium, [0.38, 0.022, 0.022], [0.62, 2.34, -0.28]);
    this.box(relayProc, titanium, [0.24, 0.02, 0.02], [0.62, 2.5, -0.28]);
    this.mesh(relayProc, new THREE.SphereGeometry(0.08, 12, 10), gold, [0.62, 2.68, -0.28], false);
    this.relayBeaconGlow = this.addGlowAccent(relayProc, [0.62, 2.68, -0.28], '#f4d068', 0.52, 0.34, 0.56, 0.26, 0.08, 2.4, 2.1, 'onegate');

    // Relay mast truss and hard-mounted service rack.
    this.box(relayProc, frame, [0.84, 0.23, 0.68], [-0.36, 1.88, -0.08]);
    for (let i = 0; i < 5; i++) {
      this.box(relayProc, titanium, [0.07, 0.27, 0.72], [-0.69 + 0.16 * i, 1.9, -0.08]);
    }
    for (const side of [-1, 1]) {
      this.strut(relayProc, new THREE.Vector3(0.62 + side * 0.26, 1.77, -0.28),
        new THREE.Vector3(0.62, 2.39, -0.28), 0.013, 0.028, copper);
      this.box(relayProc, ivory, [0.13, 0.42, 0.08], [side * 0.86, 0.31, 0.73]);
    }

    // 4. ComplianceAgent — Analysis station
    const lab = this.place('complianceagent', 6.3, -6.3, 1.78);
    this.pad(lab, 2.18, 8, '#64e2f0');
    this.contactAo(lab, 1.84, 0.085, 0.5);
    const labProc = this.createProceduralGroup('complianceagent', lab);
    this.box(labProc, frame, [2.76, 0.16, 1.44], [0, 0.16, 0]);
    this.box(labProc, ivory, [2.66, 1.56, 1.32], [0, 0.98, 0]);
    this.box(labProc, titanium, [2.78, 0.18, 1.46], [0, 1.8, 0]);
    // Roof hemispherical sensor dome + compact antenna mast
    this.mesh(labProc, new THREE.CylinderGeometry(0.36, 0.38, 0.08, 16), frame, [-0.54, 1.92, -0.06]);
    this.mesh(
      labProc,
      new THREE.SphereGeometry(0.31, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      ivory,
      [-0.54, 1.95, -0.06],
    );
    this.mesh(labProc, new THREE.CylinderGeometry(0.02, 0.032, 0.38, 8), titanium, [0.76, 2.08, -0.26]);
    const labBeaconMat = this.trackMaterial(cyan.clone());
    this.labBeaconMats.push(labBeaconMat);
    this.mesh(labProc, new THREE.SphereGeometry(0.042, 8, 6), labBeaconMat, [0.76, 2.28, -0.26], false);
    this.labBeaconGlow = this.addGlowAccent(labProc, [0.76, 2.28, -0.26], '#7ee8f2', 0.14, 0.35, 0.36, 0.27, 0.02, 1.8, 0.5, 'complianceagent');
    // Recessed analytical viewport window + 3 glowing cyan bars + spill glow
    this.box(labProc, frame, [1.62, 0.84, 0.06], [-0.34, 1.06, 0.65]);
    this.box(labProc, titanium, [1.66, 0.055, 0.16], [-0.34, 1.49, 0.7]);
    this.box(labProc, glass, [1.48, 0.7, 0.04], [-0.34, 1.06, 0.675], false);
    for (let index = 0; index < 3; index++) {
      const barMat = this.standardMaterial('#3c8490', {
        roughness: 0.22,
        metalness: 0.1,
        emissive: '#64e2f0',
        emissiveIntensity: 1.2,
      });
      this.labBarMats.push(barMat);
      this.box(labProc, barMat, [0.92 - index * 0.17, 0.034, 0.028], [-0.41, 1.24 - index * 0.17, 0.704], false);
    }
    this.labScreenGlow = this.addGlowAccent(labProc, [-0.34, 1.06, 0.82], '#66e4f2', 0.25, 0.26, 1.26, 0.26, 0.04, 1.7, 0.9, 'complianceagent');
    // Compact right airlock panel + tiny warm airlock status pip
    this.box(labProc, frame, [0.56, 1.04, 0.05], [0.84, 0.76, 0.66]);
    this.box(labProc, titanium, [0.44, 0.92, 0.035], [0.84, 0.76, 0.68]);
    this.box(labProc, amber, [0.06, 0.06, 0.04], [0.68, 1.1, 0.7], false);
    this.labAirlockGlow = this.addGlowAccent(labProc, [0.68, 1.1, 0.74], '#ffaa5e', 0.34, 0.2, 0.24, 0.12, 0.05, 1.5, 2.7, 'complianceagent');
    // Side cryo/power cylinder with metallic copper collar bands + feed pipe
    this.mesh(labProc, new THREE.CylinderGeometry(0.28, 0.3, 1.3, 14), frame, [1.48, 0.78, -0.1]);
    this.mesh(
      labProc,
      new THREE.SphereGeometry(0.28, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      titanium,
      [1.48, 1.42, -0.1],
    );
    for (const collarY of [0.5, 1.14]) {
      this.mesh(labProc, new THREE.CylinderGeometry(0.305, 0.305, 0.08, 14), copper, [1.48, collarY, -0.1]);
    }
    const manifold = this.mesh(labProc, new THREE.CylinderGeometry(0.055, 0.055, 0.28, 8), copper, [1.34, 0.94, -0.1]);
    manifold.rotation.z = Math.PI / 2;

    this.box(labProc, frame, [0.82, 0.12, 0.4], [0.84, 0.2, 0.86]);
    this.box(labProc, titanium, [0.88, 0.065, 0.24], [0.84, 0.12, 1.14]);
    this.box(labProc, glass, [0.26, 0.23, 0.04], [0.84, 0.95, 0.7]);
    this.box(labProc, copper, [1.54, 0.095, 0.042], [-0.37, 0.46, 0.67]);
    for (const x of [-1.29, 0.46, 1.28]) {
      this.box(labProc, titanium, [0.085, 1.55, 0.085], [x, 0.98, 0.68]);
    }
    lab.updateMatrixWorld(true);
    const labCorners: Record<keyof MarsTerminalQuad, THREE.Vector3> = {
      tl: lab.localToWorld(new THREE.Vector3(-1.08, 1.41, 0.695)),
      tr: lab.localToWorld(new THREE.Vector3(0.4, 1.41, 0.695)),
      br: lab.localToWorld(new THREE.Vector3(0.4, 0.71, 0.695)),
      bl: lab.localToWorld(new THREE.Vector3(-1.08, 0.71, 0.695)),
    };
    const labCenter = lab.localToWorld(new THREE.Vector3(-0.34, 1.06, 0.695));

    // Per-station screen corners + tailored heroic close-up framing (leaves hardware iconic behind the frameless glass)
    this.stationScreens = {
      terminal: {
        corners: terminalCorners,
        center: terminalCenter,
        screenWidth: 1.26,
        camOffsetX: 0.14,
        camOffsetY: 0.62,
        camDistanceMul: 1.05,
        minDistance: 4.8,
        lookOffsetX: 0,
        lookOffsetY: 0.28,
        lookOffsetZ: 0,
      },
      pulseim: {
        corners: dishCorners,
        center: dishCenter,
        screenWidth: 1.18,
        camOffsetX: 1.05,
        camOffsetY: 1.18,
        camDistanceMul: 1.16,
        minDistance: 5.5,
        lookOffsetX: -0.18,
        lookOffsetY: 1.12,
        lookOffsetZ: -0.35,
      },
      onegate: {
        corners: relayCorners,
        center: relayCenter,
        screenWidth: 1.48,
        camOffsetX: -0.68,
        camOffsetY: 0.64,
        camDistanceMul: 1.08,
        minDistance: 5.2,
        lookOffsetX: 0.12,
        lookOffsetY: 0.56,
        lookOffsetZ: -0.12,
      },
      complianceagent: {
        corners: labCorners,
        center: labCenter,
        screenWidth: 1.48,
        camOffsetX: -0.52,
        camOffsetY: 0.62,
        camDistanceMul: 1.08,
        minDistance: 5.2,
        lookOffsetX: 0.34,
        lookOffsetY: 0.52,
        lookOffsetZ: -0.12,
      },
    };

    // World-space bounding boxes (inflated for camera clearance) so cross-station camera glides never clip towers
    const addObstacle = (id: MarsScreenStationId, group: THREE.Group) => {
      const { padXZ, padTop } = OBSTACLE_PADDING[id];
      const box = this.computeStationObstacleBox(group, padXZ, padTop);
      this.stationObstacles.push({ id, box });
    };
    addObstacle('terminal', terminal);
    addObstacle('pulseim', dish);
    addObstacle('onegate', relay);
    addObstacle('complianceagent', lab);
    // Twin photovoltaic wings on a low rack west of the dish.
    const solarRack = new THREE.Group();
    solarRack.position.set(-10.6, this.heightAt(-10.6, -9.8), -9.8);
    solarRack.rotation.y = 0.21;
    this.scene.add(solarRack);
    const silicon = this.standardMaterial('#263c5b', { roughness: 0.32, metalness: 0.46 });
    for (const side of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(side * 1.62, 0.96, 0);
      wing.rotation.x = -0.96;
      solarRack.add(wing);
      this.box(solarRack, frame, [0.15, 1.04, 0.18], [wing.position.x, 0.47, 0]);
      this.box(solarRack, titanium, [0.86, 0.16, 0.68], [wing.position.x, 0.045, 0]);
      this.box(wing, titanium, [3.13, 1.78, 0.09], [0, 0, 0]);
      for (let column = 0; column < 4; column++) {
        for (const row of [-1, 1]) {
          this.box(wing, silicon, [0.735, 0.81, 0.025], [(column - 1.5) * 0.765, row * 0.427, 0.052], false);
        }
      }
    }

    const feeder = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-12.2, 0, -9.45), new THREE.Vector3(-10.6, 0, -9.1),
      new THREE.Vector3(-9, 0, -9.45), new THREE.Vector3(-8.35, 0, -8.65),
      new THREE.Vector3(-7.85, 0, -7.2), new THREE.Vector3(-6.45, 0, -6.75),
    ]);
    for (const point of feeder.points) point.y = this.heightAt(point.x, point.z) + 0.045;
    this.mesh(this.scene, new THREE.TubeGeometry(feeder, 48, 0.042, 6), frame, [0, 0, 0]);

    // 5. Shuttle — Return to orbit (three-quarter hero profile showcasing hull, legs & aft thruster glow)
    const ship = this.place('shuttle', 13.5, -13.8, 1.68);
    this.pad(ship, 2.82, 24, '#ff9c54');
    this.contactAo(ship, 2.1, 0.085, 0.42);
    ship.rotation.y = -0.86;
    const shipProc = this.createProceduralGroup('shuttle', ship);
    // Crisp beveled hexagonal lander hull + tapered aerodynamic nose fairing
    const hull = this.mesh(shipProc, new THREE.CylinderGeometry(0.64, 0.98, 2.52, 6), ivory, [0, 1.36, 0]);
    hull.rotation.x = Math.PI / 2;
    const nose = this.mesh(shipProc, new THREE.CylinderGeometry(0.24, 0.64, 0.78, 6), ivory, [0, 1.36, 1.65]);
    nose.rotation.x = Math.PI / 2;
    const noseCap = this.mesh(shipProc, new THREE.CylinderGeometry(0.11, 0.24, 0.16, 6), titanium, [0, 1.36, 2.11]);
    noseCap.rotation.x = Math.PI / 2;
    const noseCollar = this.mesh(shipProc, new THREE.TorusGeometry(0.65, 0.028, 6, 6), copper, [0, 1.36, 1.26], false);
    noseCollar.rotation.z = Math.PI / 6;
    // Dorsal spine & compact vertical stabilizer
    this.box(shipProc, titanium, [0.24, 0.18, 1.42], [0, 2.0, -0.58]);
    this.box(shipProc, titanium, [0.1, 0.52, 0.68], [0, 2.16, -1.04]);
    // Glossy obsidian wrap cockpit canopy
    const canopy = this.mesh(shipProc, new THREE.SphereGeometry(0.58, 18, 12), glass, [0, 1.76, 0.64]);
    canopy.scale.set(0.84, 0.44, 1.22);
    for (const side of [-1, 1]) {
      const nacelle = this.mesh(shipProc, new THREE.CylinderGeometry(0.17, 0.24, 1.32, 10), titanium, [side * 1.21, 1.27, -0.39]);
      nacelle.rotation.x = Math.PI / 2;
      this.mesh(shipProc, new THREE.TorusGeometry(0.17, 0.04, 6, 12), copper, [side * 1.21, 1.27, 0.27]);
      this.mesh(shipProc, new THREE.CircleGeometry(0.148, 12), frame, [side * 1.21, 1.27, 0.28]);
      this.box(shipProc, amber, [0.06, 0.05, 0.19], [side * 1.46, 1.2, -0.36], false);
    }
    // Wing pods, articulated landing legs, wide footpads & warm-amber running lights
    let navLeftGlow: THREE.Sprite | null = null;
    let navRightGlow: THREE.Sprite | null = null;
    for (const side of [-1, 1]) {
      this.box(shipProc, titanium, [1.04, 0.17, 1.38], [side * 0.94, 1.16, -0.3]);
      this.box(shipProc, frame, [0.96, 0.09, 0.2], [side * 0.94, 1.15, 0.39]);
      // Main articulated landing leg + hydraulic diagonal brace + wide footpad resting cleanly on pad deck (y=0.082)
      this.strut(
        shipProc,
        new THREE.Vector3(side * 1.19, 0.16, -0.22),
        new THREE.Vector3(side * 0.92, 1.1, -0.22),
        0.052,
        0.044,
        frame,
        8,
      );
      this.strut(
        shipProc,
        new THREE.Vector3(side * 1.07, 0.44, -0.22),
        new THREE.Vector3(side * 0.56, 0.96, -0.22),
        0.028,
        0.028,
        titanium,
        6,
      );
      this.mesh(shipProc, new THREE.CylinderGeometry(0.24, 0.3, 0.09, 6), frame, [side * 1.19, 0.125, -0.22]);
      // Warm amber side running light + subtle halo
      this.box(shipProc, amber, [0.16, 0.1, 0.07], [side * 0.75, 1.47, 0.6], false);
      const navGlow = this.addGlowAccent(
        shipProc,
        [side * 0.82, 1.47, 0.66],
        '#ffa85c',
        0.34,
        0.32,
        0.4,
        0.18,
        0.04,
        2.1,
        side > 0 ? 0.5 : 1.9,
        'shuttle',
      );
      if (side < 0) navLeftGlow = navGlow;
      else navRightGlow = navGlow;
    }
    this.shuttleNavLeftGlow = navLeftGlow!;
    this.shuttleNavRightGlow = navRightGlow!;
    // Forward nose landing strut + compact front footpad resting flush on pad deck
    this.strut(
      shipProc,
      new THREE.Vector3(0, 0.15, 1.24),
      new THREE.Vector3(0, 0.92, 1.02),
      0.042,
      0.036,
      frame,
      8,
    );
    this.mesh(shipProc, new THREE.CylinderGeometry(0.18, 0.23, 0.08, 6), frame, [0, 0.12, 1.24]);
    // Aft engine bell nozzle + warm idle thruster glow (brightens smoothly when shuttle is hovered)
    const nozzle = this.mesh(shipProc, new THREE.CylinderGeometry(0.36, 0.54, 0.52, 14), frame, [0, 1.28, -1.46]);
    nozzle.rotation.x = Math.PI / 2;
    const shuttleThrusterMat = this.standardMaterial('#8d4522', {
      roughness: 0.2,
      metalness: 0.1,
      emissive: '#ff8a3d',
      emissiveIntensity: 0.95,
    });
    this.shuttleThrusterMats.push(shuttleThrusterMat);
    const thrusterCore = this.mesh(
      shipProc,
      new THREE.CircleGeometry(0.38, 16),
      shuttleThrusterMat,
      [0, 1.28, -1.68],
      false,
      false,
    );
    thrusterCore.rotation.y = Math.PI;
    this.shuttleThrusterGlow = this.addGlowAccent(shipProc, [0, 1.28, -1.82], '#ff9547', 0.34, 0.54, 0.96, 0.72, 0.06, 3.2, 0.2, 'shuttle');

    // Atmospheric drifting dust veils & touchdown dust puffs (soft low-opacity veils, zero harsh stripes)
    this.windDust = WIND_VEILS.map((lane) => this.addDust(lane.tint));
    this.touchdownDust = [this.addDust('#dc9779'), this.addDust('#cf8a6e')];

    // Backlit floating Martian dust motes (~144 warm amber/peach specks)
    const moteCount = 144;
    this.dustMotesPositions = new Float32Array(moteCount * 3);
    const moteColors = new Float32Array(moteCount * 3);
    const moteColor = new THREE.Color();
    let moteSeed = 1337;
    const nextMoteRand = () => {
      moteSeed = (Math.imul(moteSeed, 1664525) + 1013904223) >>> 0;
      return moteSeed / 4294967296;
    };
    for (let i = 0; i < moteCount; i++) {
      const x = -18 + nextMoteRand() * 40;
      const z = -18 + nextMoteRand() * 31;
      const groundY = this.heightAt(x, z);
      const baseY = groundY + 0.35 + nextMoteRand() * 5.8;
      this.dustMotes.push({
        x,
        baseY,
        z,
        speed: 0.32 + nextMoteRand() * 0.58,
        bobAmp: 0.08 + nextMoteRand() * 0.22,
        bobFreq: 0.45 + nextMoteRand() * 0.85,
        phase: nextMoteRand() * Math.PI * 2,
      });
      this.dustMotesPositions[i * 3] = x;
      this.dustMotesPositions[i * 3 + 1] = baseY;
      this.dustMotesPositions[i * 3 + 2] = z;
      moteColor.setHSL(0.055 + nextMoteRand() * 0.035, 0.75, 0.68 + nextMoteRand() * 0.2);
      moteColor.toArray(moteColors, i * 3);
    }
    this.dustMotesGeometry = new THREE.BufferGeometry();
    this.dustMotesGeometry.setAttribute('position', new THREE.BufferAttribute(this.dustMotesPositions, 3));
    this.dustMotesGeometry.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
    this.geometries.add(this.dustMotesGeometry);

    this.dustMotesMaterial = this.trackMaterial(
      new THREE.PointsMaterial({
        map: this.glowTexture,
        size: 0.145,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.dustMotesPoints = new THREE.Points(this.dustMotesGeometry, this.dustMotesMaterial);
    this.dustMotesPoints.frustumCulled = false;
    this.scene.add(this.dustMotesPoints);

    // Concurrently lazy-load Blender-authored GLBs; procedural silhouettes remain active until each asset arrives.
    this.startLazyModelLoads();
  }

  private createProceduralGroup(id: MarsTargetId, stationGroup: THREE.Group): THREE.Group {
    const proceduralGroup = new THREE.Group();
    proceduralGroup.name = `procedural_${id}`;
    stationGroup.add(proceduralGroup);
    this.stations.set(id, { id, group: stationGroup, proceduralGroup, modelGroup: null });
    return proceduralGroup;
  }

  private computeStationObstacleBox(group: THREE.Group, padXZ: number, padTop: number): THREE.Box3 {
    group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    const walk = (node: THREE.Object3D) => {
      if (!node.visible || node instanceof THREE.Sprite || this.signalRingObjects.has(node)) return;
      if (node instanceof THREE.Mesh && node.geometry) {
        if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
        if (node.geometry.boundingBox) {
          tmpBox.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
          box.union(tmpBox);
        }
      }
      for (const child of node.children) walk(child);
    };
    walk(group);
    if (!box.isEmpty()) {
      box.min.x -= padXZ;
      box.max.x += padXZ;
      box.min.z -= padXZ;
      box.max.z += padXZ;
      box.max.y += padTop;
    }
    return box;
  }

  private refreshStationObstacle(id: MarsScreenStationId): void {
    const station = this.stations.get(id);
    const obstacle = this.stationObstacles.find((entry) => entry.id === id);
    if (!station || !obstacle) return;
    const { padXZ, padTop } = OBSTACLE_PADDING[id];
    const nextBox = this.computeStationObstacleBox(station.group, padXZ, padTop);
    if (!nextBox.isEmpty()) obstacle.box.copy(nextBox);
  }

  private startLazyModelLoads(): void {
    if (shouldUseProceduralMarsModels()) return;
    for (const id of MARS_MODEL_IDS) {
      void loadMarsStationModel(id, { signal: this.modelAbort.signal })
        .then((model) => {
          if (!model) return;
          if (this.disposed || this.modelAbort.signal.aborted) {
            disposeObjectResources(model);
            return;
          }
          this.attachStationModel(id, model);
        })
        .catch((error) => {
          console.warn(`[marsModels] Unexpected error binding ${id}.glb; keeping procedural fallback.`, error);
        });
    }

    void loadMarsTerrainModel('mars_cliffs', { signal: this.modelAbort.signal })
      .then((model) => {
        if (!model) return;
        if (this.disposed || this.modelAbort.signal.aborted) {
          disposeObjectResources(model);
          return;
        }
        this.attachCliffsModel(model);
      })
      .catch((error) => {
        console.warn('[marsModels] Unexpected error binding mars_cliffs.glb; keeping procedural cliffs.', error);
      });

    void loadMarsTerrainModel('mars_rocks', { signal: this.modelAbort.signal })
      .then((model) => {
        if (!model) return;
        if (this.disposed || this.modelAbort.signal.aborted) {
          disposeObjectResources(model);
          return;
        }
        this.attachRocksModel(model);
      })
      .catch((error) => {
        console.warn('[marsModels] Unexpected error binding mars_rocks.glb; keeping procedural rocks.', error);
      });
  }

  private attachCliffsModel(model: THREE.Group): void {
    if (this.glbCliffsGroup) {
      disposeObjectResources(model);
      return;
    }

    const oldResources = collectModelResources(model);
    let vertexColorMat: THREE.MeshStandardMaterial | null = null;
    let plainMat: THREE.MeshStandardMaterial | null = null;
    let meshCount = 0;

    const getMat = (hasVertexColors: boolean): THREE.MeshStandardMaterial => {
      if (hasVertexColors) {
        if (!vertexColorMat) {
          vertexColorMat = this.standardMaterial('#ffffff', {
            vertexColors: true,
            roughness: 0.98,
            metalness: 0.02,
            flatShading: false,
          });
          enhanceEscarpmentMaterial(vertexColorMat);
        }
        return vertexColorMat;
      }
      if (!plainMat) {
        plainMat = this.standardMaterial('#925042', {
          vertexColors: false,
          roughness: 0.98,
          metalness: 0.02,
          flatShading: false,
        });
        enhanceEscarpmentMaterial(plainMat);
      }
      return plainMat;
    };

    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !object.geometry) return;
      meshCount += 1;
      const hasVertexColors = Boolean(object.geometry.getAttribute('color'));
      object.material = getMat(hasVertexColors);
      object.castShadow = false;
      object.receiveShadow = false;
      this.geometries.add(object.geometry);
    });

    // Discard unused imported PBR materials/textures now that GLSL-enhanced materials are bound.
    for (const material of oldResources.materials) material.dispose();
    for (const texture of oldResources.textures) texture.dispose();

    if (meshCount === 0) {
      for (const geometry of oldResources.geometries) {
        geometry.dispose();
        this.geometries.delete(geometry);
      }
      return;
    }

    model.name = 'glb_mars_cliffs';
    this.scene.add(model);
    this.glbCliffsGroup = model;
    this.proceduralCliffsGroup.visible = false;
    this.onModelLoaded?.();
  }

  private attachRocksModel(model: THREE.Group): void {
    if (this.glbRocksGroup) {
      disposeObjectResources(model);
      return;
    }

    model.updateMatrixWorld(true);
    const oldResources = collectModelResources(model);
    const namedGeos = new Map<string, THREE.BufferGeometry>();
    const fallbackGeos: THREE.BufferGeometry[] = [];
    const seenGeos = new Set<THREE.BufferGeometry>();

    const registerMeshGeo = (name: string, mesh: THREE.Mesh) => {
      let geo = mesh.geometry;
      if (!(geo instanceof THREE.BufferGeometry)) return;
      // Bake any non-identity local transform on the prototype mesh before instancing (preserve authored normals).
      if (!mesh.matrixWorld.equals(new THREE.Matrix4())) {
        const baked = geo.clone();
        baked.applyMatrix4(mesh.matrixWorld);
        if (!baked.getAttribute('normal')) baked.computeVertexNormals();
        geo = baked;
      }
      if (!seenGeos.has(geo)) {
        seenGeos.add(geo);
        this.geometries.add(geo);
        fallbackGeos.push(geo);
      }
      if (name && !namedGeos.has(name)) {
        namedGeos.set(name, geo);
      }
    };

    for (const protoName of ROCK_PROTOTYPE_NAMES) {
      const node = model.getObjectByName(protoName);
      if (!node) continue;
      if (node instanceof THREE.Mesh) {
        registerMeshGeo(protoName, node);
      } else {
        node.traverse((child) => {
          if (child instanceof THREE.Mesh && !namedGeos.has(protoName)) {
            registerMeshGeo(protoName, child);
          }
        });
      }
    }

    if (fallbackGeos.length === 0) {
      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          registerMeshGeo(child.name || '', child);
        }
      });
    }

    // Release replaced/unused source geometries and default GLB materials/textures.
    for (const geometry of oldResources.geometries) {
      if (!seenGeos.has(geometry)) geometry.dispose();
    }
    for (const material of oldResources.materials) material.dispose();
    for (const texture of oldResources.textures) texture.dispose();

    if (fallbackGeos.length === 0) {
      return;
    }

    const prototypes = ROCK_PROTOTYPE_NAMES.map(
      (name, index) => namedGeos.get(name) ?? fallbackGeos[index % fallbackGeos.length],
    );

    const material = this.standardMaterial('#ffffff', {
      roughness: 0.95,
      metalness: 0.04,
      flatShading: false,
    });
    enhanceBasaltRockMaterial(material);

    const rocksGroup = new THREE.Group();
    rocksGroup.name = 'glb_mars_rocks';
    this.populateRockInstances(this.roadSamples, prototypes, material, rocksGroup, true);

    // Add restrained left/right corridor hero boulders to frame foreground & mid-ground depth.
    const heroProtoMap = new Map<string, THREE.BufferGeometry>();
    ROCK_PROTOTYPE_NAMES.forEach((name, idx) => heroProtoMap.set(name, prototypes[idx]));
    const heroColor = new THREE.Color();
    for (const placement of HERO_BOULDER_PLACEMENTS) {
      const { x, z, scale, yScale, rotY, proto, tint } = placement;
      if (STATION_FOOTPRINTS.some((s) => Math.hypot(x - s.x, z - s.z) < s.clearance + scale * 1.15)) continue;
      if (Math.hypot(x - SOLAR_RACK_FOOTPRINT.x, z - SOLAR_RACK_FOOTPRINT.z) < SOLAR_RACK_FOOTPRINT.clearance + scale) continue;
      if (this.roadSamples.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (scale + 1.4) ** 2)) continue;
      const geo = heroProtoMap.get(proto) ?? fallbackGeos[0];
      const heroInst = new THREE.InstancedMesh(geo, material, 1);
      const transform = new THREE.Object3D();
      transform.position.set(x, this.heightAt(x, z) - scale * 0.16, z);
      transform.rotation.set(0.06, rotY, -0.05);
      transform.scale.set(scale * 1.06, scale * yScale, scale * 0.96);
      transform.updateMatrix();
      heroInst.setMatrixAt(0, transform.matrix);
      heroInst.setColorAt(0, heroColor.set(tint));
      heroInst.castShadow = true;
      heroInst.receiveShadow = true;
      heroInst.instanceMatrix.needsUpdate = true;
      if (heroInst.instanceColor) heroInst.instanceColor.needsUpdate = true;
      rocksGroup.add(heroInst);
    }

    this.scene.add(rocksGroup);
    this.glbRocksGroup = rocksGroup;
    this.proceduralRocksGroup.visible = false;
    this.onModelLoaded?.();
  }

  private isNonShadowNode(node: THREE.Object3D): boolean {
    let cursor: THREE.Object3D | null = node;
    while (cursor) {
      if (cursor.name === 'anim_dish_azimuth') return false;
      if (ANIM_LEAF_NODE_RE.test(cursor.name)) return true;
      cursor = cursor.parent;
    }
    return false;
  }

  private calibrateGlbMaterial(material: THREE.Material): void {
    if (!(material instanceof THREE.MeshStandardMaterial)) return;
    // Match the procedural scene PMREM response and ACES Filmic tone mapping.
    material.envMapIntensity = 1.0;
    material.toneMapped = true;
    const name = material.name || '';
    if (/^dish_metal/i.test(name)) {
      material.side = THREE.DoubleSide;
    }
    const emissiveLum = material.emissive.r + material.emissive.g + material.emissive.b;
    if (/^glass/i.test(name)) {
      if (emissiveLum > 0.005) {
        // Blender premultiplies emission strengths < 1.0 into emissiveFactor without the extension, so allow up to 1.0 here.
        material.emissiveIntensity = THREE.MathUtils.clamp(material.emissiveIntensity, 0.35, 1.0);
      }
    } else if (INDICATOR_MAT_RE.test(name) || emissiveLum > 0.02) {
      if (emissiveLum > 0.005) {
        material.emissiveIntensity = THREE.MathUtils.clamp(material.emissiveIntensity, 0.85, 1.85);
      }
    }
  }

  private prepareGlbMeshes(model: THREE.Group): void {
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      let skipCast = this.isNonShadowNode(object);
      let skipReceive = skipCast;
      for (const mat of mats) {
        this.calibrateGlbMaterial(mat);
        const matName = mat.name || '';
        const isGlass = GLASS_MAT_RE.test(matName);
        const isTransparent = mat.transparent && mat.opacity < 0.99;
        const isIndicator = INDICATOR_MAT_RE.test(matName);
        const isEmissive =
          !isGlass &&
          mat instanceof THREE.MeshStandardMaterial &&
          mat.emissiveIntensity > 0.25 &&
          mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05;
        if (isGlass) {
          // Glass never casts shadows onto bays behind it, while receiving soft visor/brow shadows on CRT faces.
          skipCast = true;
        } else if (isIndicator || isTransparent || isEmissive) {
          skipCast = true;
          skipReceive = true;
        }
      }
      object.castShadow = !skipCast;
      object.receiveShadow = !skipReceive;
    });
  }

  private cloneNodeStandardMaterials(node: THREE.Object3D): THREE.MeshStandardMaterial[] {
    const clonedMap = new Map<THREE.Material, THREE.Material>();
    const results: THREE.MeshStandardMaterial[] = [];

    const cloneOne = (mat: THREE.Material): THREE.Material => {
      const existing = clonedMap.get(mat);
      if (existing) return existing;
      const copy = mat.clone();
      this.calibrateGlbMaterial(copy);
      this.trackMaterial(copy);
      clonedMap.set(mat, copy);
      if (copy instanceof THREE.MeshStandardMaterial) results.push(copy);
      return copy;
    };

    node.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (Array.isArray(object.material)) {
        object.material = object.material.map(cloneOne);
      } else if (object.material instanceof THREE.Material) {
        object.material = cloneOne(object.material);
      }
    });

    return results;
  }

  private toEmissiveEntries(materials: THREE.MeshStandardMaterial[]): EmissiveMatEntry[] {
    return materials.map((mat) => ({
      mat,
      baseColor: mat.color.clone(),
      baseEmissiveIntensity: mat.emissiveIntensity,
    }));
  }

  private reparentGlowToSocket(
    sprite: THREE.Sprite,
    target: THREE.Object3D | undefined,
    fallbackParent: THREE.Object3D,
  ): void {
    if (target) {
      target.add(sprite);
      sprite.position.set(0, 0, 0);
    } else {
      // Preserve world-space position when a named socket/glow empty is omitted.
      fallbackParent.attach(sprite);
    }
  }

  private updateAnchorFromModel(id: MarsTargetId, model: THREE.Group): void {
    const anchorNode = model.getObjectByName(`anchor_${id}`);
    if (!anchorNode) return;
    const target = this.anchors.get(id) ?? new THREE.Vector3();
    anchorNode.getWorldPosition(target);
    this.anchors.set(id, target);
  }

  private updateScreenCornersFromModel(id: MarsScreenStationId, model: THREE.Group): void {
    const tlNode = model.getObjectByName(`screen_${id}_tl`);
    const trNode = model.getObjectByName(`screen_${id}_tr`);
    const brNode = model.getObjectByName(`screen_${id}_br`);
    const blNode = model.getObjectByName(`screen_${id}_bl`);
    if (!tlNode || !trNode || !brNode || !blNode) {
      console.warn(`[marsModels] ${id}.glb is missing one or more screen_${id}_* corner nodes; keeping procedural screen quad.`);
      return;
    }

    const rig = this.stationScreens[id];
    tlNode.getWorldPosition(rig.corners.tl);
    trNode.getWorldPosition(rig.corners.tr);
    brNode.getWorldPosition(rig.corners.br);
    blNode.getWorldPosition(rig.corners.bl);
    rig.center
      .copy(rig.corners.tl)
      .add(rig.corners.tr)
      .add(rig.corners.br)
      .add(rig.corners.bl)
      .multiplyScalar(0.25);
    const width = rig.corners.tl.distanceTo(rig.corners.tr);
    if (Number.isFinite(width) && width > 0.1) {
      rig.screenWidth = width;
    }
  }

  private attachStationModel(id: MarsTargetId, model: THREE.Group): void {
    const station = this.stations.get(id);
    if (!station || station.modelGroup) {
      disposeObjectResources(model);
      return;
    }

    const resources = collectModelResources(model);
    for (const geometry of resources.geometries) this.geometries.add(geometry);
    for (const material of resources.materials) this.materials.add(material);
    for (const texture of resources.textures) this.textures.add(texture);

    this.prepareGlbMeshes(model);

    // Mount directly on the sintered pad deck surface before reading world-space anchors/corners.
    model.position.set(0, PAD_DECK_Y, 0);
    station.group.add(model);
    station.modelGroup = model;
    station.group.updateMatrixWorld(true);

    this.updateAnchorFromModel(id, model);
    if (id !== 'shuttle') {
      this.updateScreenCornersFromModel(id, model);
    }

    // Bind per-station animated parts and reparent additive glow sprites/signal rings before hiding procedural geometry.
    if (id === 'terminal') {
      const scanNode = model.getObjectByName('anim_terminal_scan');
      if (scanNode) {
        this.terminalScanNode = scanNode;
        this.terminalScanBaseX = scanNode.position.x;
        const cloned = this.cloneNodeStandardMaterials(scanNode);
        if (cloned.length > 0) this.terminalScanMats = this.toEmissiveEntries(cloned);
      }

      const lineMats: THREE.MeshStandardMaterial[] = [];
      for (let i = 0; i < 3; i++) {
        const lineNode = model.getObjectByName(`anim_terminal_line_${i}`);
        if (lineNode) lineMats.push(...this.cloneNodeStandardMaterials(lineNode));
      }
      if (lineMats.length > 0) this.terminalLineMats = this.toEmissiveEntries(lineMats);

      this.reparentGlowToSocket(
        this.terminalScreenGlow,
        model.getObjectByName('glow_terminal_screen'),
        station.group,
      );
    } else if (id === 'pulseim') {
      const azimuthNode = model.getObjectByName('anim_dish_azimuth');
      if (azimuthNode) {
        this.dishAzimuth = azimuthNode;
      }

      const nextBarNodes: DishBarNode[] = [];
      const nextBarMats: THREE.MeshStandardMaterial[] = [];
      for (let i = 0; i < 7; i++) {
        const barNode = model.getObjectByName(`anim_dish_bar_${i}`);
        if (!barNode) continue;
        nextBarNodes.push({ node: barNode, baseScaleY: barNode.scale.y || 1 });
        nextBarMats.push(...this.cloneNodeStandardMaterials(barNode));
      }
      if (nextBarNodes.length > 0) this.dishBarNodes = nextBarNodes;
      if (nextBarMats.length > 0) this.dishBarMats = this.toEmissiveEntries(nextBarMats);

      this.reparentGlowToSocket(
        this.dishScreenGlow,
        model.getObjectByName('glow_pulseim_screen'),
        station.group,
      );
      this.reparentGlowToSocket(
        this.dishHornGlow,
        model.getObjectByName('socket_dish_horn'),
        azimuthNode ?? station.group,
      );

      const ringOrigin = model.getObjectByName('socket_dish_ring_origin');
      const tiltGroup = model.getObjectByName('dish_reflector_tilt');
      if (ringOrigin) {
        for (const ring of this.signalRings) {
          ringOrigin.add(ring.mesh);
          ring.mesh.position.set(0, 0, 0);
        }
        this.signalRingBaseY = 0;
      } else if (tiltGroup) {
        for (const ring of this.signalRings) {
          tiltGroup.add(ring.mesh);
          ring.mesh.position.set(0, 1.06, 0);
        }
        this.signalRingBaseY = 1.06;
      } else {
        for (const ring of this.signalRings) {
          (azimuthNode ?? station.group).attach(ring.mesh);
        }
        this.signalRingBaseY = 1.06;
      }
    } else if (id === 'onegate') {
      const nextRelayMats: THREE.MeshStandardMaterial[] = [];
      for (let i = 0; i < 3; i++) {
        const barNode = model.getObjectByName(`anim_relay_bar_${i}`);
        if (!barNode) continue;
        const cloned = this.cloneNodeStandardMaterials(barNode);
        if (cloned[0]) nextRelayMats.push(cloned[0]);
      }
      if (nextRelayMats.length > 0) this.relayLightMats = nextRelayMats;

      this.reparentGlowToSocket(
        this.relayScreenGlow,
        model.getObjectByName('glow_onegate_screen'),
        station.group,
      );
      this.reparentGlowToSocket(
        this.relayBeaconGlow,
        model.getObjectByName('socket_relay_beacon'),
        station.group,
      );
    } else if (id === 'complianceagent') {
      const nextLabBars: THREE.MeshStandardMaterial[] = [];
      for (let i = 0; i < 3; i++) {
        const barNode = model.getObjectByName(`anim_lab_bar_${i}`);
        if (!barNode) continue;
        const cloned = this.cloneNodeStandardMaterials(barNode);
        if (cloned[0]) nextLabBars.push(cloned[0]);
      }
      if (nextLabBars.length > 0) this.labBarMats = nextLabBars;

      const beaconNode = model.getObjectByName('anim_lab_beacon');
      if (beaconNode) {
        const cloned = this.cloneNodeStandardMaterials(beaconNode);
        if (cloned.length > 0) this.labBeaconMats = cloned;
      }

      this.reparentGlowToSocket(
        this.labScreenGlow,
        model.getObjectByName('glow_complianceagent_screen'),
        station.group,
      );
      this.reparentGlowToSocket(
        this.labBeaconGlow,
        model.getObjectByName('glow_complianceagent_beacon') ?? beaconNode,
        station.group,
      );
      this.reparentGlowToSocket(
        this.labAirlockGlow,
        model.getObjectByName('socket_airlock_pip'),
        station.group,
      );
    } else if (id === 'shuttle') {
      const thrusterNode = model.getObjectByName('anim_shuttle_thruster');
      if (thrusterNode) {
        const cloned = this.cloneNodeStandardMaterials(thrusterNode);
        if (cloned.length > 0) this.shuttleThrusterMats = cloned;
      }

      this.reparentGlowToSocket(
        this.shuttleNavLeftGlow,
        model.getObjectByName('socket_nav_left'),
        station.group,
      );
      this.reparentGlowToSocket(
        this.shuttleNavRightGlow,
        model.getObjectByName('socket_nav_right'),
        station.group,
      );
      this.reparentGlowToSocket(
        this.shuttleThrusterGlow,
        model.getObjectByName('socket_thruster_glow'),
        station.group,
      );
    }

    // Hide the procedural placeholder only after sockets/glows are safely reparented (shared materials stay alive for dispose()).
    station.proceduralGroup.visible = false;
    station.group.updateMatrixWorld(true);

    if (id !== 'shuttle') {
      this.refreshStationObstacle(id);
    }
    this.projectionDirty = true;
    this.onModelLoaded?.();
  }

  setDishTargeted(targeted: boolean): void {
    this.setHoveredStation(targeted ? 'pulseim' : null);
  }

  setHoveredStation(id: MarsTargetId | null): void {
    this.hoveredStation = id;
  }

  setPointer(nx: number, ny: number): void {
    this.targetPointerX = THREE.MathUtils.clamp(nx, -0.5, 0.5);
    this.targetPointerY = THREE.MathUtils.clamp(ny, -0.5, 0.5);
  }

  setTerminalFocus(progress: number): void {
    this.setStationFocus(this.focusStation, progress);
  }

  setStationFocus(station: MarsScreenStationId, progress: number, instant = false): void {
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    const stationChanged = station !== this.focusStation;
    const prevStation = this.focusStation;
    const prevProgress = this.focusProgress;

    if (stationChanged) {
      if (!instant && Math.max(prevProgress, clamped) > 0.05 && this.width > 0 && this.height > 0) {
        const aspect = this.width / this.height;
        const fov = this.computeFov(aspect);
        this.computeStationPose(prevStation, aspect, fov, this.tmpCamPos, this.tmpLookAt);
        if (this.panActive) {
          this.panStartPos.copy(this.focusPosePos);
          this.panStartLook.copy(this.focusPoseLook);
        } else {
          this.panStartPos.copy(this.tmpCamPos);
          this.panStartLook.copy(this.tmpLookAt);
        }
        this.computeStationPose(station, aspect, fov, this.panEndPos, this.panEndLook);
        const travelDist = this.panStartPos.distanceTo(this.panEndPos);
        this.panDuration = THREE.MathUtils.clamp(0.42 + ((travelDist - 4.0) / 13.0) * 0.43, 0.42, 0.85);
        this.panLift = this.computeObstacleLift(this.panStartPos, this.panEndPos, prevStation, station);
        this.panPullback = THREE.MathUtils.clamp((travelDist - 5.5) * 0.09, 0, 0.95);
        this.panElapsed = 0;
        this.panActive = true;
      } else {
        this.panActive = false;
      }
      this.focusStation = station;
      this.projectionDirty = true;
    }

    if (Math.abs(clamped - this.focusProgress) > 1e-5) {
      this.focusProgress = clamped;
      if (clamped <= 0.001) this.panActive = false;
      this.projectionDirty = true;
    }
  }

  private computeFov(aspect: number): number {
    return Math.max(40, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(29)) / aspect)));
  }

  private computeStationPose(
    station: MarsScreenStationId,
    aspect: number,
    fovDeg: number,
    outPos: THREE.Vector3,
    outLook: THREE.Vector3,
  ): void {
    const rig = this.stationScreens[station];
    const baseDist = rig.screenWidth / (0.28 * 2 * aspect * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));
    const distance = Math.max(rig.minDistance, baseDist * rig.camDistanceMul);
    outPos.set(
      rig.center.x + rig.camOffsetX,
      rig.center.y + rig.camOffsetY,
      rig.center.z + distance,
    );
    outLook.set(
      rig.center.x + rig.lookOffsetX,
      rig.center.y + rig.lookOffsetY,
      rig.center.z + rig.lookOffsetZ,
    );
  }

  private computeObstacleLift(
    start: THREE.Vector3,
    end: THREE.Vector3,
    fromId: MarsScreenStationId,
    toId: MarsScreenStationId,
  ): number {
    let requiredLift = 0;
    const sample = new THREE.Vector3();
    for (let i = 1; i < 16; i++) {
      const t = i / 16;
      sample.lerpVectors(start, end, t);
      for (const obstacle of this.stationObstacles) {
        if (obstacle.id === fromId || obstacle.id === toId) continue;
        if (
          sample.x >= obstacle.box.min.x &&
          sample.x <= obstacle.box.max.x &&
          sample.z >= obstacle.box.min.z &&
          sample.z <= obstacle.box.max.z &&
          sample.y <= obstacle.box.max.y
        ) {
          const sinWeight = Math.max(0.25, Math.sin(Math.PI * t));
          const needed = (obstacle.box.max.y + 0.55 - sample.y) / sinWeight;
          if (needed > requiredLift) requiredLift = needed;
        }
      }
    }
    return THREE.MathUtils.clamp(requiredLift, 0, 3.6);
  }

  prepareEnvironment(renderer: THREE.WebGLRenderer): void {
    if (this.envRenderTarget) return;
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 256;
    skyCanvas.height = 128;
    const ctx = skyCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0, '#070a14');
      grad.addColorStop(0.28, '#191f35');
      grad.addColorStop(0.46, '#523b4c');
      grad.addColorStop(0.55, '#b87d63');
      grad.addColorStop(0.72, '#6d3c30');
      grad.addColorStop(1, '#331917');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 128);

      // Derive equirectangular pixel coordinates directly from this.sunDir (single source of truth).
      const dirToEquirect = (dir: THREE.Vector3): [number, number] => {
        const u = ((0.5 + Math.atan2(dir.z, dir.x) / (Math.PI * 2)) % 1 + 1) % 1;
        const v = 0.5 - Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) / Math.PI;
        return [u * skyCanvas.width, v * skyCanvas.height];
      };
      const [sunX, sunY] = dirToEquirect(this.sunDir);
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 54);
      sunGlow.addColorStop(0, 'rgba(218, 232, 255, 0.72)');
      sunGlow.addColorStop(0.35, 'rgba(240, 168, 134, 0.44)');
      sunGlow.addColorStop(1, 'rgba(240, 152, 114, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, skyCanvas.width, skyCanvas.height);

      // Opposite twilight sky fill lobe derived from mirrored sun azimuth
      const oppDir = new THREE.Vector3(-this.sunDir.x, Math.max(0.28, this.sunDir.y + 0.14), -this.sunDir.z).normalize();
      const [fillX, fillY] = dirToEquirect(oppDir);
      const coolGlow = ctx.createRadialGradient(fillX, fillY, 4, fillX, fillY, 68);
      coolGlow.addColorStop(0, 'rgba(154, 180, 244, 0.5)');
      coolGlow.addColorStop(1, 'rgba(154, 180, 244, 0)');
      ctx.fillStyle = coolGlow;
      ctx.fillRect(0, 0, skyCanvas.width, skyCanvas.height);
    }

    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    skyTex.mapping = THREE.EquirectangularReflectionMapping;

    const pmrem = new THREE.PMREMGenerator(renderer);
    try {
      this.envRenderTarget = pmrem.fromEquirectangular(skyTex);
      this.scene.environment = this.envRenderTarget.texture;
      this.scene.environmentIntensity = 0.58;
    } finally {
      skyTex.dispose();
      pmrem.dispose();
    }
  }

  compileMaterials(renderer: THREE.WebGLRenderer): Promise<THREE.Object3D> {
    return renderer.compileAsync(this.scene, this.camera);
  }

  warmUp(renderer: THREE.WebGLRenderer, reducedMotion: boolean): void {
    const scissor = renderer.getScissor(new THREE.Vector4());
    const scissorTest = renderer.getScissorTest();
    // Use the same framebuffer as landing to warm the same shader variants without painting into it.
    renderer.setScissor(0, 0, 0, 0);
    renderer.setScissorTest(true);
    try {
      this.render(renderer, 0, 0, reducedMotion);
    } finally {
      renderer.setScissor(scissor);
      renderer.setScissorTest(scissorTest);
      this.width = 0;
    }
  }

  private trackTexture<T extends THREE.Texture>(texture: T): T {
    this.textures.add(texture);
    return texture;
  }

  private trackMaterial<T extends THREE.Material>(material: T): T {
    this.materials.add(material);
    return material;
  }

  private standardMaterial(
    color: string,
    options: Omit<THREE.MeshStandardMaterialParameters, 'color'> = {},
  ): THREE.MeshStandardMaterial {
    return this.trackMaterial(new THREE.MeshStandardMaterial({ color, ...options }));
  }

  private makeRegolithBumpTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(size, size);
      const data = img.data;
      let seed = 9001;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const twoPi = Math.PI * 2;
      for (let y = 0; y < size; y++) {
        const v = (y / size) * twoPi;
        for (let x = 0; x < size; x++) {
          const u = (x / size) * twoPi;
          // Periodic tileable Martian wind ripples + fine sand grain
          const warp = Math.sin(u * 2 + v * 3) * 0.48 + Math.cos(u * 3 - v * 2) * 0.34;
          const rippleA = Math.sin(u * 7 + v * 4 + warp);
          const rippleB = Math.sin(u * 14 - v * 5 + warp * 0.7) * 0.46;
          const micro = (rand() - 0.5) * 0.42;
          const value = THREE.MathUtils.clamp(0.5 + rippleA * 0.3 + rippleB * 0.16 + micro, 0, 1);
          const byte = Math.round(value * 255);
          const idx = (y * size + x) * 4;
          data[idx] = byte;
          data[idx + 1] = byte;
          data[idx + 2] = byte;
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(24, 23);
    return texture;
  }

  private makeRegolithRoughnessTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(size, size);
      const data = img.data;
      let seed = 4242;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const twoPi = Math.PI * 2;
      for (let y = 0; y < size; y++) {
        const v = (y / size) * twoPi;
        for (let x = 0; x < size; x++) {
          const u = (x / size) * twoPi;
          const dune = Math.sin(u * 8 + v * 3) * 0.5 + 0.5;
          const grain = (rand() - 0.5) * 0.12;
          const value = THREE.MathUtils.clamp(0.84 + dune * 0.12 + grain, 0.78, 0.99);
          const byte = Math.round(value * 255);
          const idx = (y * size + x) * 4;
          data[idx] = byte;
          data[idx + 1] = byte;
          data[idx + 2] = byte;
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(24, 23);
    return texture;
  }

  private makeContactAoTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, 'rgba(20, 9, 10, 0.62)');
      grad.addColorStop(0.45, 'rgba(24, 11, 11, 0.34)');
      grad.addColorStop(0.76, 'rgba(26, 12, 12, 0.1)');
      grad.addColorStop(1, 'rgba(26, 12, 12, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    return new THREE.CanvasTexture(canvas);
  }

  private makeDustVeilTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (context) {
      const puffs = [
        [76, 68, 62, 34, 0.24],
        [118, 60, 74, 40, 0.34],
        [152, 66, 68, 36, 0.28],
        [102, 76, 66, 30, 0.2],
        [176, 68, 52, 30, 0.18],
      ] as const;
      for (const [x, y, rx, ry, opacity] of puffs) {
        context.save();
        context.translate(x, y);
        context.scale(rx, ry);
        const blend = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        blend.addColorStop(0, `rgba(255,255,255,${opacity})`);
        blend.addColorStop(0.45, `rgba(255,255,255,${opacity * 0.48})`);
        blend.addColorStop(0.8, `rgba(255,255,255,${opacity * 0.12})`);
        blend.addColorStop(1, 'rgba(255,255,255,0)');
        context.fillStyle = blend;
        context.fillRect(-1, -1, 2, 2);
        context.restore();
      }
    }
    return new THREE.CanvasTexture(canvas);
  }

  private makeGlowTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.62)');
      grad.addColorStop(0.46, 'rgba(255, 255, 255, 0.18)');
      grad.addColorStop(0.76, 'rgba(255, 255, 255, 0.04)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private addDust(tint: string): THREE.Sprite {
    const material = this.trackMaterial(
      new THREE.SpriteMaterial({
        map: this.dustVeilTexture,
        color: tint,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(material);
    sprite.visible = false;
    this.scene.add(sprite);
    return sprite;
  }

  private addGlowAccent(
    parent: THREE.Object3D,
    position: [number, number, number],
    color: string,
    baseOpacity: number,
    hoverBoost: number,
    baseScale: number,
    hoverScale: number,
    pulseAmp: number,
    pulseSpeed: number,
    phase: number,
    station: MarsTargetId,
  ): THREE.Sprite {
    const material = this.trackMaterial(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const sprite = new THREE.Sprite(material);
    sprite.position.set(...position);
    sprite.scale.set(baseScale, baseScale, 1);
    parent.add(sprite);
    this.glowAccents.push({
      sprite,
      baseOpacity,
      hoverBoost,
      baseScale,
      hoverScale,
      pulseAmp,
      pulseSpeed,
      phase,
      station,
    });
    return sprite;
  }

  private contactAo(parent: THREE.Object3D, radius: number, y: number, opacity = 0.78): void {
    const mat = opacity === 0.82 ? this.contactAoMat : this.trackMaterial(this.contactAoMat.clone());
    if (mat !== this.contactAoMat) mat.opacity = opacity;
    const disc = new THREE.CircleGeometry(radius, 28).rotateX(-Math.PI / 2);
    this.mesh(parent, disc, mat, [0, y, 0], false, false);
  }

  private updateAmbience(dt: number, descent: number, reducedMotion: boolean): void {
    const step = reducedMotion ? 0 : dt;
    this.windTime += step;

    // Smoothly damp per-station hover response weights
    const hoverK = reducedMotion || dt <= 0 ? 1 : 1 - Math.exp(-dt * 8.5);
    for (const id of Object.keys(this.hoverWeights) as MarsTargetId[]) {
      const target = this.hoveredStation === id ? 1 : 0;
      const next = this.hoverWeights[id] + (target - this.hoverWeights[id]) * hoverK;
      this.hoverWeights[id] = Math.abs(target - next) < 1e-3 ? target : next;
    }

    // Pause dish azimuth sweep smoothly when PulseIM is hovered
    if (this.hoveredStation !== 'pulseim') this.dishTime += step;
    this.dishAzimuth.rotation.y = 0.32 * Math.sin(this.dishTime * 0.37);

    // Expanding radio signal rings when PulseIM is hovered on the surface (suppressed cleanly during CRT close-up)
    const pulseHover = this.hoverWeights.pulseim;
    const ringGain = pulseHover * (1 - THREE.MathUtils.smoothstep(this.focusProgress, 0.15, 0.55));
    if (ringGain > 0.01) {
      this.signalTime += step * 0.85;
      for (const ring of this.signalRings) {
        const phase = reducedMotion ? 0.35 + ring.offset * 0.35 : (this.signalTime + ring.offset) % 1;
        ring.mesh.visible = true;
        ring.mesh.position.y = this.signalRingBaseY + phase * 1.48;
        const scale = 0.55 + phase * 1.95;
        ring.mesh.scale.set(scale, 1, scale);
        const fade = THREE.MathUtils.smoothstep(phase, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(phase, 0.48, 1));
        ring.material.opacity = ringGain * fade * 0.56;
      }
    } else {
      for (const ring of this.signalRings) ring.mesh.visible = false;
    }

    // Update twilight sky cirrus clock
    this.skyDome.uniforms.uTime.value = this.windTime;

    // Subtle per-station mini-screen dimming when that station's projected glass is opened
    const screenDim = (id: MarsScreenStationId) =>
      this.focusStation === id && !this.panActive
        ? 1 - 0.72 * THREE.MathUtils.smoothstep(this.focusProgress, 0.55, 1)
        : 1;

    // Terminal subtle scan bar animation (mint green)
    const terminalHover = this.hoverWeights.terminal;
    const terminalOutput = screenDim('terminal');
    const scanSweep = reducedMotion ? 0 : Math.sin(this.windTime * 2.2) * 0.16;
    this.terminalScanNode.position.x = this.terminalScanBaseX + scanSweep;
    for (const entry of this.terminalLineMats) {
      entry.mat.color.copy(entry.baseColor).multiplyScalar(terminalOutput);
      entry.mat.emissiveIntensity = entry.baseEmissiveIntensity * terminalOutput;
    }
    const scanRatio = reducedMotion ? 1.3 / 1.5 : (1.15 + 0.35 * Math.sin(this.windTime * 3.1)) / 1.5;
    for (const entry of this.terminalScanMats) {
      entry.mat.color.copy(entry.baseColor).multiplyScalar(terminalOutput);
      entry.mat.emissiveIntensity = (entry.baseEmissiveIntensity * scanRatio + terminalHover * 0.65) * terminalOutput;
    }

    // PulseIM base monitor animated amber uplink equalizer bars
    const dishOutput = screenDim('pulseim');
    for (const entry of this.dishBarMats) {
      entry.mat.color.copy(entry.baseColor).multiplyScalar(dishOutput);
      entry.mat.emissiveIntensity = (entry.baseEmissiveIntensity * 0.92 + pulseHover * 0.65) * dishOutput;
    }
    for (let i = 0; i < this.dishBarNodes.length; i++) {
      const bar = this.dishBarNodes[i];
      const wave = reducedMotion
        ? 0.45 + 0.35 * Math.sin(i * 1.15)
        : 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(this.windTime * (2.6 + i * 0.35) + i * 1.3));
      bar.node.scale.y = bar.baseScaleY * wave;
    }

    // OneGate sequentially pulsing gold bars
    const relayHover = this.hoverWeights.onegate;
    const relayOutput = screenDim('onegate');
    this.relayTime += step * (1 + relayHover * 1.7);
    this.relayLightMats.forEach((light, index) => {
      const pulse = (this.relayTime + 4.78 - index * 0.26) % 5;
      const base = reducedMotion
        ? 0.62
        : 0.5 + 0.95 * Math.max(0, 1 - Math.abs(pulse - 0.28) / 0.26);
      light.emissiveIntensity = (base + relayHover * 0.6) * relayOutput;
    });

    // ComplianceAgent subtle analytical readout pulse
    const labHover = this.hoverWeights.complianceagent;
    const labOutput = screenDim('complianceagent');
    for (const mat of this.labBeaconMats) {
      mat.emissiveIntensity = 1.24 + labHover * 1.3;
    }
    this.labBarMats.forEach((bar, index) => {
      const wave = reducedMotion ? 0 : Math.sin(this.windTime * 1.9 - index * 1.1) * 0.18;
      bar.emissiveIntensity = (1.12 + wave + labHover * 0.55) * labOutput;
    });

    // Shuttle warm thruster idle glow brightening smoothly on hover
    const shuttleHover = this.hoverWeights.shuttle;
    const thrusterIdle = reducedMotion ? 0 : Math.sin(this.windTime * 4.4) * 0.14;
    for (const mat of this.shuttleThrusterMats) {
      mat.emissiveIntensity = 0.88 + thrusterIdle + shuttleHover * 1.35;
    }

    // Interactive additive glow halos across all 5 stations
    for (const accent of this.glowAccents) {
      const hover = this.hoverWeights[accent.station];
      const pulse = reducedMotion ? 0 : Math.sin(this.windTime * accent.pulseSpeed + accent.phase) * accent.pulseAmp;
      const opacity = THREE.MathUtils.clamp(accent.baseOpacity + pulse + hover * accent.hoverBoost, 0, 0.95);
      const scale = accent.baseScale + hover * accent.hoverScale + pulse * 0.35;
      const accentDim = accent.station === 'shuttle' ? 1 : screenDim(accent.station);
      accent.sprite.material.opacity = opacity * accentDim;
      accent.sprite.scale.set(scale, scale, 1);
    }

    // Soft wide low-opacity Martian dust veils (never harsh horizontal lines)
    const smooth = THREE.MathUtils.smoothstep;
    for (const [index, lane] of WIND_VEILS.entries()) {
      const sprite = this.windDust[index];
      const phase = (this.windTime * lane.speed + lane.phase) % 1;
      const x = THREE.MathUtils.lerp(-20, 22, phase);
      const z = lane.depth - 0.9 * phase;
      sprite.position.set(x, this.heightAt(x, z) + lane.height * 0.34, z);
      sprite.scale.set(lane.width * (0.92 + phase * 0.24), lane.height, 1);
      sprite.material.opacity = lane.opacity * smooth(phase, 0.06, 0.26) * (1 - smooth(phase, 0.7, 0.96));
      sprite.visible = !reducedMotion && sprite.material.opacity > 0.003;
    }

    // Touchdown dust plume beside shuttle during final landing
    const burstDuration = 2.9;
    if (descent < 0.88) this.touchdownTime = 0;
    else this.touchdownTime = reducedMotion ? burstDuration : Math.min(burstDuration, this.touchdownTime + dt);
    const age = this.touchdownTime / burstDuration;
    for (const [index, sprite] of this.touchdownDust.entries()) {
      const x = 12.1 + index * 1.35 + age * 3.9;
      const z = -12.6 - index * 1.7 + age * 1.1;
      sprite.position.set(x, this.heightAt(x, z) + 0.45 + age * 0.55, z);
      sprite.scale.set(3.2 + age * 6.8, 1.05 + age * 1.15, 1);
      sprite.material.opacity = 0.26 * smooth(age, 0.01, 0.16) * (1 - smooth(age, 0.24, 1));
      sprite.visible = !reducedMotion && sprite.material.opacity > 0.003;
    }

    // Backlit Martian dust motes drifting gently in the twilight breeze
    if (step > 0) {
      for (let i = 0; i < this.dustMotes.length; i++) {
        const mote = this.dustMotes[i];
        mote.x += mote.speed * step;
        if (mote.x > 22) mote.x -= 40;
        const y = mote.baseY + Math.sin(this.windTime * mote.bobFreq + mote.phase) * mote.bobAmp;
        this.dustMotesPositions[i * 3] = mote.x;
        this.dustMotesPositions[i * 3 + 1] = y;
      }
      (this.dustMotesGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      this.dustMotesMaterial.opacity = 0.38 + 0.06 * Math.sin(this.windTime * 1.35);
    } else {
      this.dustMotesMaterial.opacity = 0.34;
    }
  }

  private mesh(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    castShadow = true,
    receiveShadow = true,
  ): THREE.Mesh {
    this.geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
    return mesh;
  }

  private box(
    parent: THREE.Object3D,
    material: THREE.Material,
    size: [number, number, number],
    position: [number, number, number],
    castShadow = true,
    receiveShadow = true,
  ): THREE.Mesh {
    return this.mesh(parent, new THREE.BoxGeometry(...size), material, position, castShadow, receiveShadow);
  }

  private strut(
    parent: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    radiusTop: number,
    radiusBottom: number,
    material: THREE.Material,
    segments = 6,
    castShadow = true,
  ): THREE.Mesh {
    const length = from.distanceTo(to);
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const dir = to.clone().sub(from).normalize();
    const mesh = this.mesh(
      parent,
      new THREE.CylinderGeometry(radiusTop, radiusBottom, length, segments),
      material,
      [mid.x, mid.y, mid.z],
      castShadow,
      true,
    );
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    return mesh;
  }

  private heightAt(x: number, z: number): number {
    const rim = THREE.MathUtils.smoothstep(Math.hypot(x, z), 10, 36);
    return -0.1 + Math.sin(x * 0.57 + z * 0.19) * 0.045 +
      rim * (0.24 + Math.sin(x * 0.25 + z * 0.46) * 0.36 + Math.cos(z * 0.19) * 0.64);
  }

  private place(id: MarsTargetId, x: number, z: number, focusHeight: number): THREE.Group {
    const group = new THREE.Group();
    const y = this.heightAt(x, z);
    group.position.set(x, y, z);
    this.scene.add(group);
    this.anchors.set(id, new THREE.Vector3(x, y + focusHeight, z));
    return group;
  }

  private pad(group: THREE.Group, radius: number, segments = 24, accentHex = '#ff9c54'): void {
    const rotY = segments === 8 ? Math.PI / 8 : 0;
    // Soft radial contact AO grounding the entire landing pad into Martian dust
    this.contactAo(group, radius * 1.48, 0.02, 0.8);

    // Outer beveled pad apron sunk slightly below local ground so pads never float on dune slopes
    const baseGeo = new THREE.CylinderGeometry(radius * 1.02, radius + 0.18, 0.092, segments);
    if (rotY) baseGeo.rotateY(rotY);
    this.mesh(group, baseGeo, this.padSurface, [0, 0.012, 0], false, true);

    // Inner recessed sintered deck plate
    const innerGeo = new THREE.CylinderGeometry(radius * 0.88, radius * 0.91, 0.028, segments);
    if (rotY) innerGeo.rotateY(rotY);
    this.mesh(group, innerGeo, this.padInner, [0, 0.068, 0], false, true);

    // Recessed accent alignment ring
    const ringGeo = new THREE.RingGeometry(radius * 0.79, radius * 0.835, segments).rotateX(-Math.PI / 2);
    if (rotY) ringGeo.rotateY(rotY);
    this.mesh(group, ringGeo, this.padStripe, [0, 0.084, 0], false, true);

    // 4 subtle perimeter anchor studs + understated corner marker pips
    const pipMat = this.standardMaterial('#4d352d', {
      roughness: 0.3,
      metalness: 0.2,
      emissive: accentHex,
      emissiveIntensity: 0.7,
    });
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const sx = Math.cos(angle) * (radius * 0.95);
      const sz = Math.sin(angle) * (radius * 0.95);
      const stud = this.box(group, this.padStudMat, [0.14, 0.052, 0.14], [sx, 0.068, sz], true, true);
      stud.rotation.y = -angle;
      this.box(group, pipMat, [0.05, 0.018, 0.05], [sx, 0.098, sz], false, false);
    }
  }

  private addWheelTracks(): THREE.CatmullRomCurve3 {
    const route = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.7, 0, 15),
      new THREE.Vector3(-3.8, 0, 7),
      new THREE.Vector3(-1.3, 0, 2.5),
      new THREE.Vector3(5.2, 0, 0.2),
      new THREE.Vector3(9.8, 0, -4.7),
      new THREE.Vector3(12.8, 0, -11.6),
    ]);
    const rutMaterial = this.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: '#3f2019',
        opacity: 0.36,
        transparent: true,
        depthWrite: false,
      }),
    );
    const rimMaterial = this.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: '#c28662',
        opacity: 0.12,
        transparent: true,
        depthWrite: false,
      }),
    );

    const buildRibbon = (offset: number, halfWidth: number, yLift: number, mat: THREE.Material) => {
      const vertices: number[] = [];
      const indices: number[] = [];
      for (let index = 0; index <= 72; index++) {
        const t = index / 72;
        const point = route.getPointAt(t);
        const tangent = route.getTangentAt(t);
        for (const side of [-1, 1]) {
          const x = point.x - tangent.z * (offset + side * halfWidth);
          const z = point.z + tangent.x * (offset + side * halfWidth);
          vertices.push(x, this.heightAt(x, z) + yLift, z);
        }
        if (index > 0) {
          const edge = index * 2;
          indices.push(edge - 2, edge - 1, edge, edge, edge - 1, edge + 1);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setIndex(indices);
      this.mesh(this.scene, geometry, mat, [0, 0, 0], false, false);
    };

    for (const offset of [-0.41, 0.41]) {
      buildRibbon(offset, 0.145, 0.036, rimMaterial);
      buildRibbon(offset, 0.088, 0.044, rutMaterial);
    }
    // Paired chevron impressions follow the local road tangent on both bends.
    const tread = new THREE.BoxGeometry(0.092, 0.006, 0.029);
    this.geometries.add(tread);
    const count = Math.floor(route.getLength() / 0.135);
    const marks = new THREE.InstancedMesh(tread, rutMaterial, count * 4);
    const stamp = new THREE.Object3D();
    let index = 0;
    for (let i = 0; i < count; i++) {
      const p = route.getPointAt(i / count);
      const tangent = route.getTangentAt(i / count);
      for (const track of [-0.41, 0.41]) {
        for (const side of [-1, 1]) {
          const offset = track + side * 0.046;
          const x = p.x - tangent.z * offset;
          const z = p.z + tangent.x * offset;
          stamp.position.set(x, this.heightAt(x, z) + 0.048, z);
          stamp.rotation.y = Math.atan2(tangent.x, tangent.z) + side * 0.36;
          stamp.updateMatrix();
          marks.setMatrixAt(index++, stamp.matrix);
        }
      }
    }
    this.scene.add(marks);
    return route;
  }

  private makeSandColor(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const pixels = ctx.createImageData(512, 512);
    let seed = 1367;
    for (let i = 0; i < 512 * 512; i++) {
      const x = (i % 512) * Math.PI / 256;
      const z = Math.floor(i / 512) * Math.PI / 256;
      const ripple = Math.sin(23 * z + 6 * x + 2 * Math.sin(3 * x + z) + Math.cos(4 * z - x));
      const drift = Math.cos(x + 3 * z) * Math.sin(x * 3 - z * 2);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = seed / 4294967296 - 0.5;
      const value = 211 + grain * 75 + drift * 23 + ripple * (9 + 8 * drift);
      pixels.data.fill(value, i * 4, i * 4 + 3);
      pixels.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const map = this.trackTexture(new THREE.CanvasTexture(canvas));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(33, 31);
    map.anisotropy = 4;
    return map;
  }

  private addOutpostCables(cableMat: THREE.Material, clampMat: THREE.Material): void {
    const runs: readonly { pts: readonly [number, number][]; radius: number; mat: THREE.Material }[] = [
      // Terminal -> OneGate primary power/fiber trunk
      {
        pts: [[-5.25, 4.42], [-4.1, 3.05], [-2.55, 1.4], [-1.25, -0.35], [-0.28, -1.75]],
        radius: 0.044,
        mat: cableMat,
      },
      // OneGate -> PulseIM twin umbilical (main power + slender copper telemetry line)
      {
        pts: [[-0.55, -3.55], [-1.85, -4.65], [-3.1, -5.65], [-3.75, -6.2]],
        radius: 0.046,
        mat: cableMat,
      },
      {
        pts: [[-0.38, -3.65], [-1.68, -4.78], [-2.95, -5.78], [-3.65, -6.32]],
        radius: 0.022,
        mat: clampMat,
      },
      // OneGate -> ComplianceAgent shielded data line
      {
        pts: [[2.25, -3.35], [3.4, -4.35], [4.55, -5.15], [5.12, -5.78]],
        radius: 0.04,
        mat: cableMat,
      },
    ];

    for (const run of runs) {
      const curve = new THREE.CatmullRomCurve3(
        run.pts.map(([x, z]) => new THREE.Vector3(x, this.heightAt(x, z) + run.radius * 0.85, z)),
      );
      this.mesh(this.scene, new THREE.TubeGeometry(curve, 36, run.radius, 6, false), run.mat, [0, 0, 0], true, true);
      // Anchor clamps along the cable run to visually ground it into Martian dust
      for (const t of [0.28, 0.72]) {
        const p = curve.getPointAt(t);
        const tangent = curve.getTangentAt(t);
        const clamp = this.box(this.scene, clampMat, [run.radius * 3.1, run.radius * 1.9, 0.14], [p.x, p.y, p.z], false, true);
        clamp.rotation.y = Math.atan2(tangent.x, tangent.z);
      }
    }
  }

  private buildTerrain(): void {
    const ground = new THREE.PlaneGeometry(180, 171, 144, 138).rotateX(-Math.PI / 2).translate(0, 0, -57);
    const positions = ground.getAttribute('position');
    const low = new THREE.Color('#6c3d31');
    const high = new THREE.Color('#be7c54');
    const color = new THREE.Color();
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      // Concentrate vertices around the pads and ruts, with coarser tessellation past the cliffs.
      const u = positions.getX(i) / 90;
      const v = (positions.getZ(i) + 57) / 85.5;
      const x = u * (34 + 56 * Math.abs(u));
      const z = v * (28.5 + 114 * Math.max(0, -v));
      positions.setXYZ(i, x, this.heightAt(x, z), z);
      ground.attributes.uv.setXY(i, x / 180 + 0.5, (28.5 - z) / 171);
      const patch = THREE.MathUtils.clamp(
        0.46 + 0.12 * Math.sin(x * 2.8 + Math.sin(z * 3.2)) * Math.cos(z * 4.3) +
          Math.sin(x * 0.36 + z * 0.16) * 0.22 +
          Math.cos(z * 0.62 - x * 0.91) * Math.sin(x * 0.43 + z * 0.88) * 0.12,
        0,
        1,
      );
      color.copy(low).lerp(high, patch).toArray(colors, i * 3);
    }
    ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    ground.computeVertexNormals();

    const terrainMat = this.standardMaterial('#ffffff', {
      vertexColors: true,
      bumpMap: this.regolithBumpTexture,
      map: this.makeSandColor(),
      bumpScale: 0.42,
      roughnessMap: this.regolithRoughnessTexture,
      roughness: 0.96,
      metalness: 0.03,
    });
    enhanceMarsTerrainMaterial(terrainMat);
    this.mesh(this.scene, ground, terrainMat, [0, 0, 0], false, true);

    this.buildEscarpments();
  }

  private buildEscarpments(): void {
    // Cross sections run from buried scree up to the caprock, then away over the crest.
    const profile = [
      [-0.22, 1.3, 0.65], [0.18, 0.87, 0.95], [0.38, 0.53, 0.84],
      [0.46, 0.39, 0.7], [0.5, 0.38, 0.92], [0.53, 0.32, 1.08],
      [0.58, 0.31, 0.62], [0.68, 0.23, 0.83], [0.73, 0.18, 1.06],
      [0.76, 0.14, 0.61], [0.91, 0.1, 0.82], [0.96, 0.11, 0.96],
      [1, 0.06, 1.18], [0.96, -0.24, 1], [0.35, -1, 0.68],
    ] as const;
    const material = this.standardMaterial('#ffffff', { vertexColors: true, flatShading: true, roughness: 1 });
    enhanceEscarpmentMaterial(material);
    const tint = new THREE.Color();
    for (const [layer, depth] of [88, 54, 34].entries()) {
      const geometry = new THREE.PlaneGeometry(1, 1, 420, profile.length - 1);
      // The first row is the foot of the cliff, reversing PlaneGeometry winding.
      geometry.index!.array.reverse();
      const vertices = geometry.getAttribute('position');
      const colors = new Float32Array(vertices.count * 3);
      const base = new THREE.Color(['#794852', '#9d5040', '#814033'][layer]);
      for (let i = 0; i <= 420; i++) {
        const x = (i / 210 - 1) * (depth + 24);
        const u = x / (depth + 19) + layer * 3.7;
        const fracture = Math.sin(u * 147) * 0.46 + Math.sin(u * 329) * 0.3 + Math.cos(u * 63) * 0.47;
        const plateau = THREE.MathUtils.smoothstep(Math.sin(u * 14) + 0.6 * Math.cos(u * 29) + fracture * 0.22, -0.56, 0.63);
        const rise = [8.3, 4.6, 1.5][layer] + [3.9, 4.2, 2.1][layer] * plateau
          + Math.sin(u * 8) * 1.2 + fracture * 0.48 + Math.sin(i * 91.7) * 0.18;
        const height = Math.max(0.85, rise * [0.67, 0.72, 0.85][layer]);
        const z = -depth + Math.cos(u * 19) * 3 + Math.sin(u * 48) + fracture * 1.3;
        for (const [j, [level, slope, brightness]] of profile.entries()) {
          const index = j * 421 + i;
          const chip = Math.sin(i * 13.8 + j * 75.1) * Math.cos(i * 31.7 - j);
          const y = level * height + chip * 0.09;
          vertices.setXYZ(index, x, j === 0 ? -2 : y, z + height * slope + chip * 0.19);
          tint.copy(base).multiplyScalar(brightness * (1 + chip * 0.09 + fracture * 0.1));
          tint.toArray(colors, index * 3);
        }
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      this.mesh(this.proceduralCliffsGroup, geometry, material, [0, 0, 0], false, false);
    }
  }

  private makeBasaltPrototype(kind: 'angularSlab' | 'erodedBoulder' | 'stratifiedOutcrop'): THREE.BufferGeometry {
    const base = new THREE.IcosahedronGeometry(1, 1);
    const pos = base.getAttribute('position');
    const v = new THREE.Vector3();

    // Deterministic wind-carving shear planes for angular Martian ventifact / basalt geometry
    const planes = kind === 'angularSlab'
      ? [
          { n: new THREE.Vector3(0.08, 0.98, 0.16).normalize(), d: 0.44 },
          { n: new THREE.Vector3(-0.12, -0.98, -0.1).normalize(), d: 0.42 },
          { n: new THREE.Vector3(0.84, 0.36, 0.4).normalize(), d: 0.86 },
        ]
      : kind === 'erodedBoulder'
      ? [
          { n: new THREE.Vector3(0.78, 0.52, 0.34).normalize(), d: 0.72 },
          { n: new THREE.Vector3(-0.68, 0.62, 0.39).normalize(), d: 0.74 },
          { n: new THREE.Vector3(0.14, 0.45, -0.88).normalize(), d: 0.76 },
          { n: new THREE.Vector3(0.0, -1.0, 0.0), d: 0.58 },
        ]
      : [
          { n: new THREE.Vector3(0.0, 1.0, 0.0), d: 0.56 },
          { n: new THREE.Vector3(0.75, 0.25, -0.61).normalize(), d: 0.82 },
          { n: new THREE.Vector3(-0.72, 0.32, 0.61).normalize(), d: 0.84 },
        ];

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      // Deterministic multi-frequency geological facet perturbation
      const ridge =
        Math.sin(v.x * 3.7 + v.z * 2.1) * 0.14 +
        Math.cos(v.y * 5.2 - v.x * 2.9) * 0.1 +
        Math.sin(v.z * 4.4 + v.y * 3.3) * 0.08;
      v.multiplyScalar(0.92 + ridge);

      if (kind === 'stratifiedOutcrop') {
        // Horizontal sedimentary step shoulders
        const step = Math.round(v.y * 3.2) / 3.2;
        v.x *= 1.15 - Math.abs(v.y) * 0.22;
        v.y = THREE.MathUtils.lerp(v.y, step, 0.32);
      }

      for (const plane of planes) {
        const proj = v.dot(plane.n);
        if (proj > plane.d) {
          v.addScaledVector(plane.n, -(proj - plane.d) * 0.82);
        }
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }

    const sculpted = base.index ? base.toNonIndexed() : base;
    if (sculpted !== base) base.dispose();
    sculpted.computeVertexNormals();
    this.geometries.add(sculpted);
    return sculpted;
  }

  private scatterBasalt(roadSamples: THREE.Vector3[]): void {
    const prototypes = [
      this.makeBasaltPrototype('angularSlab'),
      this.makeBasaltPrototype('erodedBoulder'),
      this.makeBasaltPrototype('stratifiedOutcrop'),
    ];
    const material = this.standardMaterial('#ffffff', { roughness: 0.96, flatShading: true });
    enhanceBasaltRockMaterial(material);
    this.populateRockInstances(roadSamples, prototypes, material, this.proceduralRocksGroup);
  }

  private populateRockInstances(
    roadSamples: THREE.Vector3[],
    prototypes: readonly THREE.BufferGeometry[],
    material: THREE.MeshStandardMaterial,
    targetGroup: THREE.Group,
    preserveProportions = false,
  ): void {
    const protoCount = prototypes.length;
    if (protoCount === 0) return;
    const perProtoCap = Math.max(600, Math.ceil(2850 / protoCount));
    const shadowMeshes = prototypes.map((geo) => new THREE.InstancedMesh(geo, material, perProtoCap));
    const pebbleMeshes = prototypes.map((geo) => new THREE.InstancedMesh(geo, material, perProtoCap));
    const shadowCounts = new Array<number>(protoCount).fill(0);
    const pebbleCounts = new Array<number>(protoCount).fill(0);

    const transform = new THREE.Object3D();
    const color = new THREE.Color();
    let seed = 42;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 255; i++) {
      const cx = (random() - 0.5) * 53;
      const cz = 13 - random() * 46;
      const radius = (0.075 + random() ** 3 * 0.65) * (cz < -16 ? 2.25 : 1);
      for (let j = 0; j < 10; j++) {
        const size = j === 0 ? radius : 0.02 + random() ** 2 * radius * 0.34;
        const x = cx + (random() - 0.5) * (j ? 3.8 : 0);
        const z = cz + (random() - 0.5) * (j ? 2.1 : 0);
        if (STATION_FOOTPRINTS.some((s) => Math.hypot(x - s.x, z - s.z) < s.clearance + size)) continue;
        if (roadSamples.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (size + 0.74) ** 2)) continue;
        const kindIndex = Math.floor(random() * protoCount);
        const shapeMode = kindIndex % 3;
        const xScale = preserveProportions ? 0.9 + random() * 0.24 : 1.1 + random() * 0.32;
        const yScale = preserveProportions
          ? 0.8 + random() * 0.28
          : shapeMode === 0 ? 0.38 + random() * 0.32 : shapeMode === 1 ? 0.5 + random() * 0.46 : 0.44 + random() * 0.42;
        const zScale = preserveProportions ? 0.88 + random() * 0.24 : 0.82 + random() * 0.28;
        const sink = preserveProportions ? size * 0.14 : size * 0.1;
        transform.position.set(x, this.heightAt(x, z) - sink, z);
        transform.rotation.set(random() * 0.38, random() * Math.PI * 2, random() * 0.36);
        transform.scale.set(size * xScale, size * yScale, size * zScale);
        transform.updateMatrix();
        color.set('#8f5445').multiplyScalar(0.32 + random() * 0.88);
        if (size >= 0.15 && z > -24 && shadowCounts[kindIndex] < perProtoCap) {
          shadowMeshes[kindIndex].setMatrixAt(shadowCounts[kindIndex], transform.matrix);
          shadowMeshes[kindIndex].setColorAt(shadowCounts[kindIndex]++, color);
        } else if (pebbleCounts[kindIndex] < perProtoCap) {
          pebbleMeshes[kindIndex].setMatrixAt(pebbleCounts[kindIndex], transform.matrix);
          pebbleMeshes[kindIndex].setColorAt(pebbleCounts[kindIndex]++, color);
        }
      }
    }

    for (let k = 0; k < protoCount; k++) {
      const sMesh = shadowMeshes[k];
      sMesh.count = shadowCounts[k];
      sMesh.castShadow = true;
      sMesh.receiveShadow = true;
      sMesh.instanceMatrix.needsUpdate = true;
      if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
      if (sMesh.count > 0) targetGroup.add(sMesh);
      else sMesh.dispose();

      const pMesh = pebbleMeshes[k];
      pMesh.count = pebbleCounts[k];
      pMesh.castShadow = false;
      pMesh.receiveShadow = true;
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
      if (pMesh.count > 0) targetGroup.add(pMesh);
      else pMesh.dispose();
    }
  }

  render(renderer: THREE.WebGLRenderer, descent: number, dt: number, reducedMotion: boolean): MarsOutpostProjection | undefined {
    const width = renderer.domElement.clientWidth;
    const height = renderer.domElement.clientHeight;
    if (!width || !height) return;

    // Smooth camera parallax (dampened gently while zoomed into a station, zero under reducedMotion)
    const landedWeight = descent > 0.01 ? descent : 0;
    const parallaxGain = THREE.MathUtils.lerp(1, 0.35, this.focusProgress);
    const desiredPtrX = reducedMotion ? 0 : -this.targetPointerX * 0.88 * landedWeight * parallaxGain;
    const desiredPtrY = reducedMotion ? 0 : this.targetPointerY * 0.32 * landedWeight * parallaxGain;

    if (reducedMotion || dt <= 0) {
      this.smoothPointerX = desiredPtrX;
      this.smoothPointerY = desiredPtrY;
    } else {
      const ptrK = 1 - Math.exp(-dt * 6.5);
      this.smoothPointerX += (desiredPtrX - this.smoothPointerX) * ptrK;
      this.smoothPointerY += (desiredPtrY - this.smoothPointerY) * ptrK;
      if (Math.abs(desiredPtrX - this.smoothPointerX) < 1e-4) this.smoothPointerX = desiredPtrX;
      if (Math.abs(desiredPtrY - this.smoothPointerY) < 1e-4) this.smoothPointerY = desiredPtrY;
    }

    const aspect = width / height;
    const nextFov = this.computeFov(aspect);
    const lift = 1 - descent;
    const focus = reducedMotion || width <= 920 ? 0 : this.focusProgress;

    // Compute active station close-up pose (with smooth obstacle-avoiding cross-station glide when switching channels)
    this.computeStationPose(this.focusStation, aspect, nextFov, this.tmpCamPos, this.tmpLookAt);
    if (this.panActive) {
      if (reducedMotion || focus <= 0.001) {
        this.panActive = false;
        this.focusPosePos.copy(this.tmpCamPos);
        this.focusPoseLook.copy(this.tmpLookAt);
      } else {
        // Keep destination synced if viewport aspect changed mid-pan
        this.panEndPos.copy(this.tmpCamPos);
        this.panEndLook.copy(this.tmpLookAt);
        this.panElapsed = Math.min(this.panDuration, this.panElapsed + Math.max(0, dt));
        const u = this.panDuration > 0 ? this.panElapsed / this.panDuration : 1;
        const e = u * u * (3 - 2 * u);
        const arc = Math.sin(Math.PI * u);
        this.focusPosePos.lerpVectors(this.panStartPos, this.panEndPos, e);
        this.focusPosePos.y += arc * this.panLift;
        this.focusPosePos.z += arc * this.panPullback;
        this.focusPoseLook.lerpVectors(this.panStartLook, this.panEndLook, e);
        if (u >= 1) {
          this.panActive = false;
          this.projectionDirty = true;
        }
      }
    } else {
      this.focusPosePos.copy(this.tmpCamPos);
      this.focusPoseLook.copy(this.tmpLookAt);
    }

    const lerp = THREE.MathUtils.lerp;
    this.nextCamPos.set(
      lerp(0, this.focusPosePos.x, focus) + this.smoothPointerX,
      lerp(4.23 + lift * 7.6, this.focusPosePos.y, focus) + this.smoothPointerY,
      lerp(19 + lift * 7, this.focusPosePos.z, focus),
    );
    this.nextLookAt.set(
      lerp(0, this.focusPoseLook.x, focus) + this.smoothPointerX * 0.22,
      lerp(1.48, this.focusPoseLook.y, focus) + this.smoothPointerY * 0.18,
      lerp(-5, this.focusPoseLook.z, focus),
    );

    const cameraChanged =
      this.width !== width ||
      this.height !== height ||
      Math.abs(this.lastFov - nextFov) > 1e-4 ||
      this.lastCamPos.distanceTo(this.nextCamPos) > 1e-4 ||
      this.lastLookAt.distanceTo(this.nextLookAt) > 1e-4;

    if (cameraChanged) {
      this.width = width;
      this.height = height;
      this.lastFov = nextFov;
      this.lastCamPos.copy(this.nextCamPos);
      this.lastLookAt.copy(this.nextLookAt);
      this.camera.aspect = aspect;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this.nextCamPos);
      this.camera.lookAt(this.nextLookAt);
      this.camera.updateMatrixWorld();
    }

    // Keep infinite twilight sky dome centered on active camera so horizon & Phobos track 3D look accurately
    this.skyDome.mesh.position.copy(this.camera.position);

    this.updateAmbience(dt, descent, reducedMotion);
    renderer.render(this.scene, this.camera);

    const stationChanged = this.lastProjectedStation !== this.focusStation;
    if (cameraChanged || stationChanged || this.projectionDirty) {
      this.lastProjectedStation = this.focusStation;
      this.projectionDirty = false;
      const rect = renderer.domElement.getBoundingClientRect();
      const project = (point: THREE.Vector3): { x: number; y: number; inFrustum: boolean } => {
        const ndc = this.projection.copy(point).project(this.camera);
        return {
          x: rect.left + (ndc.x * 0.5 + 0.5) * rect.width,
          y: rect.top + (0.5 - ndc.y * 0.5) * rect.height,
          inFrustum: Number.isFinite(ndc.x) && Number.isFinite(ndc.y) && ndc.z >= -1 && ndc.z <= 1,
        };
      };

      const rig = this.stationScreens[this.focusStation];
      const tl = project(rig.corners.tl);
      const tr = project(rig.corners.tr);
      const br = project(rig.corners.br);
      const bl = project(rig.corners.bl);
      const screenQuad: MarsTerminalQuad = {
        tl: { x: tl.x, y: tl.y },
        tr: { x: tr.x, y: tr.y },
        br: { x: br.x, y: br.y },
        bl: { x: bl.x, y: bl.y },
      };

      const allInFront = tl.inFrustum && tr.inFrustum && br.inFrustum && bl.inFrustum;
      const area2 =
        (tl.x * tr.y - tr.x * tl.y) +
        (tr.x * br.y - br.x * tr.y) +
        (br.x * bl.y - bl.x * br.y) +
        (bl.x * tl.y - tl.x * bl.y);
      const withinViewport = [tl, tr, br, bl].every(
        (p) => p.x >= rect.left - rect.width * 0.45 && p.x <= rect.right + rect.width * 0.45 &&
               p.y >= rect.top - rect.height * 0.45 && p.y <= rect.bottom + rect.height * 0.45,
      );
      const quadValid = !this.panActive && allInFront && withinViewport && Math.abs(area2) > 72;

      return {
        targets: Array.from(this.anchors, ([id, anchor]) => {
          const p = project(anchor);
          return { id, x: p.x, y: p.y };
        }),
        screenQuad,
        quadStation: this.focusStation,
        quadValid,
      };
    }
  }

  dispose(): void {
    this.disposed = true;
    this.modelAbort.abort();
    this.skyDome.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    this.scene.environment = null;
  }
}
