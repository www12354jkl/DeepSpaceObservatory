import * as THREE from 'three';
import type { MarsTargetId } from '@/data/marsProjects';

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

export class MarsOutpostScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.2, 190);
  private readonly anchors = new Map<MarsTargetId, THREE.Vector3>();
  private readonly projection = new THREE.Vector3();
  private readonly terminalCorners: Record<keyof MarsTerminalQuad, THREE.Vector3>;
  private readonly terminalCenter: THREE.Vector3;
  private readonly nextCamPos = new THREE.Vector3();
  private readonly nextLookAt = new THREE.Vector3();
  private readonly lastCamPos = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
  private readonly lastLookAt = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);

  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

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

  private readonly dishAzimuth = new THREE.Group();
  private readonly relayLights: THREE.MeshStandardMaterial[] = [];
  private readonly terminalLineMat: THREE.MeshStandardMaterial;
  private readonly terminalLineColor: THREE.Color;
  private readonly terminalScanMat: THREE.MeshStandardMaterial;
  private readonly terminalScanColor: THREE.Color;
  private readonly terminalScanMesh: THREE.Mesh;
  private readonly labBars: THREE.MeshStandardMaterial[] = [];
  private readonly labBeaconMat: THREE.MeshStandardMaterial;
  private readonly shuttleThrusterMat: THREE.MeshStandardMaterial;
  private readonly signalRings: SignalPulseRing[] = [];
  private readonly glowAccents: GlowAccent[] = [];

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
  private terminalFocus = 0;

  private lastFov = -1;
  private width = 0;
  private height = 0;

  constructor() {
    this.scene.fog = new THREE.FogExp2('#a67465', 0.0155);

    this.regolithBumpTexture = this.trackTexture(this.makeRegolithBumpTexture());
    this.regolithRoughnessTexture = this.trackTexture(this.makeRegolithRoughnessTexture());
    this.contactAoTexture = this.trackTexture(this.makeContactAoTexture());
    this.dustVeilTexture = this.trackTexture(this.makeDustVeilTexture());
    this.glowTexture = this.trackTexture(this.makeGlowTexture());

    // Martian twilight 3-point rig: cool indigo zenith + warm low sunset key + slate rim fill
    const hemi = new THREE.HemisphereLight('#c4d2f6', '#743e32', 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#ffc099', 2.65);
    sun.position.set(-24, 9.5, 7);
    sun.target.position.set(2.2, 0, -4.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -20;
    sun.shadow.camera.right = 20;
    sun.shadow.camera.top = 17;
    sun.shadow.camera.bottom = -15;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 66;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.028;
    sun.shadow.radius = 2.6;
    this.scene.add(sun);
    this.scene.add(sun.target);

    const skyRim = new THREE.DirectionalLight('#9eb6f4', 0.62);
    skyRim.position.set(14, 9, -18);
    this.scene.add(skyRim);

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
      emissive: '#ff9c54',
      emissiveIntensity: 1.32,
    });
    const cyan = this.standardMaterial('#3e8591', {
      roughness: 0.24,
      metalness: 0.12,
      emissive: '#64e2f0',
      emissiveIntensity: 1.24,
    });
    const dishMetal = this.standardMaterial('#d2b69f', {
      roughness: 0.3,
      metalness: 0.76,
      side: THREE.DoubleSide,
    });

    this.buildTerrain();
    this.addWheelTracks();

    // 1. Terminal — Project README
    const terminal = this.place('terminal', -6.1, 5.2, 1.32);
    this.pad(terminal, 1.44, 8, '#64e2f0');
    this.contactAo(terminal, 1.18, 0.085, 0.46);
    this.box(terminal, frame, [1.42, 0.16, 0.98], [0, 0.16, 0]);
    this.box(terminal, titanium, [1.08, 0.88, 0.68], [0, 0.66, -0.04]);
    for (const side of [-1, 1]) {
      this.box(terminal, frame, [0.065, 0.72, 0.56], [side * 0.57, 0.64, -0.04]);
    }
    this.box(terminal, frame, [0.68, 0.44, 0.16], [0, 0.58, -0.42]);
    // Power & data cable conduit from pedestal rear into pad junction box
    this.box(terminal, frame, [0.22, 0.1, 0.2], [0.46, 0.13, -0.68]);
    const conduitCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.24, 0.58, -0.46),
      new THREE.Vector3(0.36, 0.38, -0.58),
      new THREE.Vector3(0.45, 0.17, -0.66),
    ]);
    this.mesh(terminal, new THREE.TubeGeometry(conduitCurve, 12, 0.032, 7, false), copper, [0, 0, 0]);

    const consoleGroup = new THREE.Group();
    consoleGroup.position.set(0, 1.3, 0.08);
    consoleGroup.rotation.x = -0.38;
    terminal.add(consoleGroup);
    this.box(consoleGroup, ivory, [1.56, 0.7, 0.2], [0, 0, 0]);
    // Armored anti-glare visor hood (brow + side cheek shields)
    this.box(consoleGroup, titanium, [1.6, 0.055, 0.34], [0, 0.355, 0.09]);
    for (const side of [-1, 1]) {
      this.box(consoleGroup, titanium, [0.055, 0.56, 0.26], [side * 0.775, 0.09, 0.06]);
    }
    this.box(consoleGroup, glass, [1.26, 0.46, 0.022], [0, 0.02, 0.105], false);
    // Front face of the glass in the tilted console's local coordinate system.
    this.terminalCorners = {
      tl: consoleGroup.localToWorld(new THREE.Vector3(-0.63, 0.25, 0.116)),
      tr: consoleGroup.localToWorld(new THREE.Vector3(0.63, 0.25, 0.116)),
      br: consoleGroup.localToWorld(new THREE.Vector3(0.63, -0.21, 0.116)),
      bl: consoleGroup.localToWorld(new THREE.Vector3(-0.63, -0.21, 0.116)),
    };
    this.terminalCenter = consoleGroup.localToWorld(new THREE.Vector3(0, 0.02, 0.116));
    this.terminalLineMat = this.trackMaterial(cyan.clone());
    this.terminalLineColor = cyan.color.clone();
    this.box(consoleGroup, this.terminalLineMat, [0.64, 0.024, 0.02], [-0.18, 0.13, 0.12], false);
    this.box(consoleGroup, this.terminalLineMat, [0.46, 0.018, 0.02], [-0.27, 0.055, 0.12], false);
    this.box(consoleGroup, this.terminalLineMat, [0.54, 0.018, 0.02], [-0.23, -0.02, 0.12], false);
    this.terminalScanMat = this.standardMaterial('#4295a2', {
      roughness: 0.2,
      metalness: 0.1,
      emissive: '#7cf0ff',
      emissiveIntensity: 1.5,
    });
    this.terminalScanColor = this.terminalScanMat.color.clone();
    this.terminalScanMesh = this.box(
      consoleGroup,
      this.terminalScanMat,
      [0.36, 0.02, 0.022],
      [-0.32, -0.095, 0.122],
      false,
    );
    this.box(consoleGroup, amber, [0.24, 0.024, 0.022], [0.38, -0.26, 0.109], false);
    this.addGlowAccent(consoleGroup, [0, 0.04, 0.22], '#66e4f2', 0.24, 0.22, 1.35, 0.22, 0.03, 1.6, 0.4, 'terminal');

    // 2. PulseIM — Communications dish
    const dish = this.place('pulseim', -4.5, -6.8, 3.0);
    this.pad(dish, 2.28, 24, '#ff9c54');
    this.contactAo(dish, 1.96, 0.085, 0.5);
    this.box(dish, frame, [2.84, 0.14, 2.0], [0, 0.15, 0.1]);
    this.box(dish, ivory, [2.74, 0.72, 1.9], [0, 0.54, 0.1]);
    this.box(dish, titanium, [2.8, 0.1, 1.96], [0, 0.93, 0.1]);
    for (const x of [-0.79, 0, 0.79]) {
      this.box(dish, frame, [0.54, 0.32, 0.035], [x, 0.58, 1.055]);
      this.box(dish, glass, [0.46, 0.24, 0.028], [x, 0.58, 1.075], false);
      this.box(dish, cyan, [0.28, 0.02, 0.018], [x - 0.05, 0.6, 1.092], false);
    }
    this.mesh(dish, new THREE.CylinderGeometry(0.24, 0.48, 1.66, 8), frame, [0, 1.74, 0]);
    this.mesh(dish, new THREE.CylinderGeometry(0.32, 0.35, 0.14, 12), copper, [0, 2.46, 0]);

    const reflector = new THREE.Group();
    reflector.rotation.set(0.76, 0, -0.26);
    this.dishAzimuth.position.y = 2.54;
    this.dishAzimuth.add(reflector);
    dish.add(this.dishAzimuth);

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
    this.addGlowAccent(reflector, [0, 1.0, 0], '#ffaa63', 0.42, 0.4, 0.72, 0.36, 0.05, 2.0, 1.1, 'pulseim');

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
      this.signalRings.push({ mesh: ringMesh, material: ringMat, offset: i * 0.5 });
    }

    // 3. OneGate — Signal relay (elevated anchor focusHeight = 2.05 keeps caption cleanly above amber beacon tip)
    const relay = this.place('onegate', 0.9, -2.6, 2.05);
    this.pad(relay, 1.96, 8, '#ff9c54');
    this.contactAo(relay, 1.58, 0.085, 0.48);
    this.box(relay, frame, [2.16, 0.42, 1.46], [0, 0.29, 0]);
    this.box(relay, titanium, [1.82, 1.24, 1.22], [0, 1.06, 0]);
    this.box(relay, ivory, [1.92, 0.12, 1.3], [0, 1.72, 0]);
    // Side thermal radiator fins on both flanks
    for (const side of [-1, 1]) {
      this.box(relay, copper, [0.06, 0.92, 0.14], [side * 0.94, 1.06, -0.24]);
      this.box(relay, copper, [0.06, 0.92, 0.14], [side * 0.94, 1.06, 0.24]);
      for (let fin = 0; fin < 4; fin++) {
        this.box(relay, frame, [0.16, 0.06, 0.86], [side * 0.99, 0.74 + fin * 0.22, 0]);
      }
    }
    // Recessed dark gateway display + 3 sequentially pulsing amber bars
    this.box(relay, frame, [1.62, 0.78, 0.06], [0, 1.08, 0.61]);
    this.box(relay, glass, [1.48, 0.64, 0.04], [0, 1.08, 0.635], false);
    for (let index = 0; index < 3; index++) {
      const light = this.standardMaterial('#8b5230', {
        roughness: 0.22,
        metalness: 0.12,
        emissive: '#ff9a55',
        emissiveIntensity: 0.55,
      });
      this.relayLights.push(light);
      this.box(relay, light, [0.26, 0.064, 0.044], [0.44 - index * 0.44, 1.08, 0.665], false);
    }
    this.addGlowAccent(relay, [0, 1.08, 0.78], '#ffa65f', 0.24, 0.24, 1.15, 0.25, 0.04, 1.8, 0.3, 'onegate');
    // Tall mast + crossbars + elevated glowing amber beacon (center y=2.68, top y=2.76)
    this.mesh(relay, new THREE.CylinderGeometry(0.12, 0.15, 0.1, 8), frame, [0.62, 1.81, -0.28]);
    this.mesh(relay, new THREE.CylinderGeometry(0.036, 0.066, 0.86, 8), ivory, [0.62, 2.25, -0.28]);
    this.box(relay, titanium, [0.38, 0.022, 0.022], [0.62, 2.34, -0.28]);
    this.box(relay, titanium, [0.24, 0.02, 0.02], [0.62, 2.5, -0.28]);
    this.mesh(relay, new THREE.SphereGeometry(0.08, 12, 10), amber, [0.62, 2.68, -0.28], false);
    this.addGlowAccent(relay, [0.62, 2.68, -0.28], '#ffa459', 0.54, 0.34, 0.56, 0.26, 0.08, 2.4, 2.1, 'onegate');

    // 4. ComplianceAgent — Analysis station
    const lab = this.place('complianceagent', 6.3, -6.3, 1.78);
    this.pad(lab, 2.18, 8, '#64e2f0');
    this.contactAo(lab, 1.84, 0.085, 0.5);
    this.box(lab, frame, [2.76, 0.16, 1.44], [0, 0.16, 0]);
    this.box(lab, ivory, [2.66, 1.56, 1.32], [0, 0.98, 0]);
    this.box(lab, titanium, [2.78, 0.18, 1.46], [0, 1.8, 0]);
    // Roof hemispherical sensor dome + compact antenna mast
    this.mesh(lab, new THREE.CylinderGeometry(0.36, 0.38, 0.08, 16), frame, [-0.54, 1.92, -0.06]);
    this.mesh(
      lab,
      new THREE.SphereGeometry(0.31, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      ivory,
      [-0.54, 1.95, -0.06],
    );
    this.mesh(lab, new THREE.CylinderGeometry(0.02, 0.032, 0.38, 8), titanium, [0.76, 2.08, -0.26]);
    this.labBeaconMat = this.trackMaterial(cyan.clone());
    this.mesh(lab, new THREE.SphereGeometry(0.042, 8, 6), this.labBeaconMat, [0.76, 2.28, -0.26], false);
    this.addGlowAccent(lab, [0.76, 2.28, -0.26], '#7ee8f2', 0.14, 0.35, 0.36, 0.27, 0.02, 1.8, 0.5, 'complianceagent');
    // Recessed analytical viewport window + 3 glowing cyan bars + spill glow
    this.box(lab, frame, [1.62, 0.84, 0.06], [-0.34, 1.06, 0.65]);
    this.box(lab, titanium, [1.66, 0.055, 0.16], [-0.34, 1.49, 0.7]);
    this.box(lab, glass, [1.48, 0.7, 0.04], [-0.34, 1.06, 0.675], false);
    for (let index = 0; index < 3; index++) {
      const barMat = this.standardMaterial('#3c8490', {
        roughness: 0.22,
        metalness: 0.1,
        emissive: '#64e2f0',
        emissiveIntensity: 1.2,
      });
      this.labBars.push(barMat);
      this.box(lab, barMat, [0.92 - index * 0.17, 0.034, 0.028], [-0.41, 1.24 - index * 0.17, 0.704], false);
    }
    this.addGlowAccent(lab, [-0.34, 1.06, 0.82], '#66e4f2', 0.25, 0.26, 1.26, 0.26, 0.04, 1.7, 0.9, 'complianceagent');
    // Compact right airlock panel + tiny warm airlock status pip
    this.box(lab, frame, [0.56, 1.04, 0.05], [0.84, 0.76, 0.66]);
    this.box(lab, titanium, [0.44, 0.92, 0.035], [0.84, 0.76, 0.68]);
    this.box(lab, amber, [0.06, 0.06, 0.04], [0.68, 1.1, 0.7], false);
    this.addGlowAccent(lab, [0.68, 1.1, 0.74], '#ffaa5e', 0.34, 0.2, 0.24, 0.12, 0.05, 1.5, 2.7, 'complianceagent');
    // Side cryo/power cylinder with metallic copper collar bands + feed pipe
    this.mesh(lab, new THREE.CylinderGeometry(0.28, 0.3, 1.3, 14), frame, [1.48, 0.78, -0.1]);
    this.mesh(
      lab,
      new THREE.SphereGeometry(0.28, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      titanium,
      [1.48, 1.42, -0.1],
    );
    for (const collarY of [0.5, 1.14]) {
      this.mesh(lab, new THREE.CylinderGeometry(0.305, 0.305, 0.08, 14), copper, [1.48, collarY, -0.1]);
    }
    const manifold = this.mesh(lab, new THREE.CylinderGeometry(0.055, 0.055, 0.28, 8), copper, [1.34, 0.94, -0.1]);
    manifold.rotation.z = Math.PI / 2;

    // 5. Shuttle — Return to orbit (three-quarter hero profile showcasing hull, legs & aft thruster glow)
    const ship = this.place('shuttle', 13.5, -13.8, 1.68);
    this.pad(ship, 2.82, 24, '#ff9c54');
    this.contactAo(ship, 2.1, 0.085, 0.42);
    ship.rotation.y = -0.86;
    // Crisp beveled hexagonal lander hull + tapered aerodynamic nose fairing
    const hull = this.mesh(ship, new THREE.CylinderGeometry(0.64, 0.98, 2.52, 6), ivory, [0, 1.36, 0]);
    hull.rotation.x = Math.PI / 2;
    const nose = this.mesh(ship, new THREE.CylinderGeometry(0.24, 0.64, 0.78, 6), ivory, [0, 1.36, 1.65]);
    nose.rotation.x = Math.PI / 2;
    const noseCap = this.mesh(ship, new THREE.CylinderGeometry(0.11, 0.24, 0.16, 6), titanium, [0, 1.36, 2.11]);
    noseCap.rotation.x = Math.PI / 2;
    const noseCollar = this.mesh(ship, new THREE.TorusGeometry(0.65, 0.028, 6, 6), copper, [0, 1.36, 1.26], false);
    noseCollar.rotation.z = Math.PI / 6;
    // Dorsal spine & compact vertical stabilizer
    this.box(ship, titanium, [0.24, 0.18, 1.42], [0, 2.0, -0.58]);
    this.box(ship, titanium, [0.1, 0.52, 0.68], [0, 2.16, -1.04]);
    // Glossy obsidian wrap cockpit canopy
    const canopy = this.mesh(ship, new THREE.SphereGeometry(0.58, 18, 12), glass, [0, 1.76, 0.64]);
    canopy.scale.set(0.84, 0.44, 1.22);
    // Wing pods, articulated landing legs, wide footpads & warm-amber running lights
    for (const side of [-1, 1]) {
      this.box(ship, titanium, [1.04, 0.17, 1.38], [side * 0.94, 1.16, -0.3]);
      this.box(ship, frame, [0.96, 0.09, 0.2], [side * 0.94, 1.15, 0.39]);
      // Main articulated landing leg + hydraulic diagonal brace + wide footpad resting cleanly on pad deck (y=0.082)
      this.strut(
        ship,
        new THREE.Vector3(side * 1.19, 0.16, -0.22),
        new THREE.Vector3(side * 0.92, 1.1, -0.22),
        0.052,
        0.044,
        frame,
        8,
      );
      this.strut(
        ship,
        new THREE.Vector3(side * 1.07, 0.44, -0.22),
        new THREE.Vector3(side * 0.56, 0.96, -0.22),
        0.028,
        0.028,
        titanium,
        6,
      );
      this.mesh(ship, new THREE.CylinderGeometry(0.24, 0.3, 0.09, 6), frame, [side * 1.19, 0.125, -0.22]);
      // Warm amber side running light + subtle halo
      this.box(ship, amber, [0.16, 0.1, 0.07], [side * 0.75, 1.47, 0.6], false);
      this.addGlowAccent(
        ship,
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
    }
    // Forward nose landing strut + compact front footpad resting flush on pad deck
    this.strut(
      ship,
      new THREE.Vector3(0, 0.15, 1.24),
      new THREE.Vector3(0, 0.92, 1.02),
      0.042,
      0.036,
      frame,
      8,
    );
    this.mesh(ship, new THREE.CylinderGeometry(0.18, 0.23, 0.08, 6), frame, [0, 0.12, 1.24]);
    // Aft engine bell nozzle + warm idle thruster glow (brightens smoothly when shuttle is hovered)
    const nozzle = this.mesh(ship, new THREE.CylinderGeometry(0.36, 0.54, 0.52, 14), frame, [0, 1.28, -1.46]);
    nozzle.rotation.x = Math.PI / 2;
    this.shuttleThrusterMat = this.standardMaterial('#8d4522', {
      roughness: 0.2,
      metalness: 0.1,
      emissive: '#ff8a3d',
      emissiveIntensity: 0.95,
    });
    const thrusterCore = this.mesh(
      ship,
      new THREE.CircleGeometry(0.38, 16),
      this.shuttleThrusterMat,
      [0, 1.28, -1.68],
      false,
      false,
    );
    thrusterCore.rotation.y = Math.PI;
    this.addGlowAccent(ship, [0, 1.28, -1.82], '#ff9547', 0.34, 0.54, 0.96, 0.72, 0.06, 3.2, 0.2, 'shuttle');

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
    this.terminalFocus = progress;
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

      // Warm left-horizon sunset glow lobe for metallic highlights
      const sunGlow = ctx.createRadialGradient(54, 62, 2, 54, 62, 56);
      sunGlow.addColorStop(0, 'rgba(255, 210, 172, 0.92)');
      sunGlow.addColorStop(0.42, 'rgba(240, 152, 114, 0.42)');
      sunGlow.addColorStop(1, 'rgba(240, 152, 114, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, 256, 128);

      // Cool indigo opposite sky fill lobe
      const coolGlow = ctx.createRadialGradient(196, 38, 4, 196, 38, 66);
      coolGlow.addColorStop(0, 'rgba(148, 174, 240, 0.45)');
      coolGlow.addColorStop(1, 'rgba(148, 174, 240, 0)');
      ctx.fillStyle = coolGlow;
      ctx.fillRect(0, 0, 256, 128);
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
  ): void {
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

    // Expanding radio signal rings when PulseIM is hovered
    const pulseHover = this.hoverWeights.pulseim;
    if (pulseHover > 0.01) {
      this.signalTime += step * 0.85;
      for (const ring of this.signalRings) {
        const phase = reducedMotion ? 0.35 + ring.offset * 0.35 : (this.signalTime + ring.offset) % 1;
        ring.mesh.visible = true;
        ring.mesh.position.y = 1.06 + phase * 1.48;
        const scale = 0.55 + phase * 1.95;
        ring.mesh.scale.set(scale, 1, scale);
        const fade = THREE.MathUtils.smoothstep(phase, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(phase, 0.48, 1));
        ring.material.opacity = pulseHover * fade * 0.56;
      }
    } else {
      for (const ring of this.signalRings) ring.mesh.visible = false;
    }

    // Terminal subtle scan bar animation
    const terminalHover = this.hoverWeights.terminal;
    const terminalOutput = 1 - 0.95 * THREE.MathUtils.smoothstep(this.terminalFocus, 0.55, 1);
    const scanSweep = reducedMotion ? 0 : Math.sin(this.windTime * 2.2) * 0.16;
    this.terminalScanMesh.position.x = -0.24 + scanSweep;
    this.terminalLineMat.color.copy(this.terminalLineColor).multiplyScalar(terminalOutput);
    this.terminalLineMat.emissiveIntensity = 1.24 * terminalOutput;
    this.terminalScanMat.color.copy(this.terminalScanColor).multiplyScalar(terminalOutput);
    this.terminalScanMat.emissiveIntensity =
      ((reducedMotion ? 1.3 : 1.15 + 0.35 * Math.sin(this.windTime * 3.1)) + terminalHover * 0.65) * terminalOutput;

    // OneGate sequentially pulsing amber bars
    const relayHover = this.hoverWeights.onegate;
    this.relayTime += step * (1 + relayHover * 1.7);
    this.relayLights.forEach((light, index) => {
      const pulse = (this.relayTime + 4.78 - index * 0.26) % 5;
      const base = reducedMotion
        ? 0.62
        : 0.5 + 0.95 * Math.max(0, 1 - Math.abs(pulse - 0.28) / 0.26);
      light.emissiveIntensity = base + relayHover * 0.6;
    });

    // ComplianceAgent subtle analytical readout pulse
    const labHover = this.hoverWeights.complianceagent;
    this.labBeaconMat.emissiveIntensity = 1.24 + labHover * 1.3;
    this.labBars.forEach((bar, index) => {
      const wave = reducedMotion ? 0 : Math.sin(this.windTime * 1.9 - index * 1.1) * 0.18;
      bar.emissiveIntensity = 1.12 + wave + labHover * 0.55;
    });

    // Shuttle warm thruster idle glow brightening smoothly on hover
    const shuttleHover = this.hoverWeights.shuttle;
    const thrusterIdle = reducedMotion ? 0 : Math.sin(this.windTime * 4.4) * 0.14;
    this.shuttleThrusterMat.emissiveIntensity = 0.88 + thrusterIdle + shuttleHover * 1.35;

    // Interactive additive glow halos across all 5 stations
    for (const accent of this.glowAccents) {
      const hover = this.hoverWeights[accent.station];
      const pulse = reducedMotion ? 0 : Math.sin(this.windTime * accent.pulseSpeed + accent.phase) * accent.pulseAmp;
      const opacity = THREE.MathUtils.clamp(accent.baseOpacity + pulse + hover * accent.hoverBoost, 0, 0.95);
      const scale = accent.baseScale + hover * accent.hoverScale + pulse * 0.35;
      accent.sprite.material.opacity = opacity * (accent.station === 'terminal' ? terminalOutput : 1);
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

  private addWheelTracks(): void {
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
  }

  private buildTerrain(): void {
    const ground = new THREE.PlaneGeometry(180, 171, 82, 76).rotateX(-Math.PI / 2).translate(0, 0, -57);
    const positions = ground.getAttribute('position');
    const low = new THREE.Color('#6c3d31');
    const high = new THREE.Color('#be7c54');
    const color = new THREE.Color();
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      positions.setY(i, this.heightAt(x, z));
      const patch = THREE.MathUtils.clamp(
        0.5 +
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
      bumpScale: 0.34,
      roughnessMap: this.regolithRoughnessTexture,
      roughness: 0.96,
      metalness: 0.03,
    });
    this.mesh(this.scene, ground, terrainMat, [0, 0, 0], false, true);

    // Split rocks into shadow-casting foreground/midground stones & lightweight distant twilight ridges
    const stoneMat = this.standardMaterial('#925747', {
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    });
    const shape = new THREE.DodecahedronGeometry(1);
    this.geometries.add(shape);

    interface RockPlacement {
      matrix: THREE.Matrix4;
      color: THREE.Color;
    }
    const nearRocks: RockPlacement[] = [];
    const farRidges: RockPlacement[] = [];
    const transform = new THREE.Object3D();
    let seed = 42;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 136; i++) {
      const x = (random() - 0.5) * 82;
      const z = 16 - random() * 87;
      const ridge = z < -39;
      const distant = z < -55;
      const size = ridge ? 3 + random() * 7 : 0.12 + random() * 0.48;
      const rx = x * (distant ? 1.65 : 1);
      const rz = z - (distant ? 28 : 0);

      // Keep foreground stones clear of landing pads
      if (!ridge && STATION_FOOTPRINTS.some((s) => Math.hypot(rx - s.x, rz - s.z) < s.clearance)) {
        // Consume same random sequence for deterministic remaining placements
        random(); random(); random(); random();
        continue;
      }

      transform.position.set(rx, this.heightAt(x, z) - size * 0.16, rz);
      transform.rotation.set(random() * 0.3, random() * Math.PI, random() * 0.37);
      transform.scale.set(size * (ridge ? 1.8 : 1.14), size * (distant ? 0.92 : 0.58), size * 0.72);
      transform.updateMatrix();

      const rockColor = new THREE.Color().setHSL(
        ridge ? 0.048 : 0.055,
        ridge ? 0.16 : 0.14,
        (ridge ? 0.4 : 0.44) + random() * 0.28,
      );
      if (ridge) farRidges.push({ matrix: transform.matrix.clone(), color: rockColor });
      else nearRocks.push({ matrix: transform.matrix.clone(), color: rockColor });
    }

    if (nearRocks.length) {
      const nearMesh = new THREE.InstancedMesh(shape, stoneMat, nearRocks.length);
      nearMesh.castShadow = true;
      nearMesh.receiveShadow = true;
      nearRocks.forEach((entry, idx) => {
        nearMesh.setMatrixAt(idx, entry.matrix);
        nearMesh.setColorAt(idx, entry.color);
      });
      nearMesh.instanceMatrix.needsUpdate = true;
      if (nearMesh.instanceColor) nearMesh.instanceColor.needsUpdate = true;
      this.scene.add(nearMesh);
    }

    if (farRidges.length) {
      const ridgeMesh = new THREE.InstancedMesh(shape, stoneMat, farRidges.length);
      ridgeMesh.castShadow = false;
      ridgeMesh.receiveShadow = false;
      farRidges.forEach((entry, idx) => {
        ridgeMesh.setMatrixAt(idx, entry.matrix);
        ridgeMesh.setColorAt(idx, entry.color);
      });
      ridgeMesh.instanceMatrix.needsUpdate = true;
      if (ridgeMesh.instanceColor) ridgeMesh.instanceColor.needsUpdate = true;
      this.scene.add(ridgeMesh);
    }
  }

  render(renderer: THREE.WebGLRenderer, descent: number, dt: number, reducedMotion: boolean):
    { targets: MarsTargetPoint[]; terminalQuad: MarsTerminalQuad } | undefined {
    const width = renderer.domElement.clientWidth;
    const height = renderer.domElement.clientHeight;
    if (!width || !height) return;

    // Smooth camera parallax (subtle ±0.44 X, ±0.16 Y while landed; zero under reducedMotion)
    const landedWeight = descent > 0.01 ? descent : 0;
    const desiredPtrX = reducedMotion ? 0 : -this.targetPointerX * 0.88 * landedWeight;
    const desiredPtrY = reducedMotion ? 0 : this.targetPointerY * 0.32 * landedWeight;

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
    const nextFov = Math.max(40, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(29)) / aspect)));
    const lift = 1 - descent;
    const focus = reducedMotion || width <= 920 ? 0 : this.terminalFocus;
    const terminal = this.terminalCenter;
    const distance = Math.max(4.7, 1.26 / (0.28 * 2 * aspect * Math.tan(THREE.MathUtils.degToRad(nextFov / 2))));
    const lerp = THREE.MathUtils.lerp;

    this.nextCamPos.set(
      lerp(0, terminal.x, focus) + this.smoothPointerX,
      lerp(4.23 + lift * 7.6, terminal.y + 0.5, focus) + this.smoothPointerY,
      lerp(19 + lift * 7, terminal.z + distance, focus),
    );
    this.nextLookAt.set(
      lerp(0, terminal.x, focus) + this.smoothPointerX * 0.22,
      lerp(1.48, terminal.y - 0.09, focus) + this.smoothPointerY * 0.18,
      lerp(-5, terminal.z, focus),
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

    this.updateAmbience(dt, descent, reducedMotion);
    renderer.render(this.scene, this.camera);

    if (cameraChanged) {
      const rect = renderer.domElement.getBoundingClientRect();
      const project = (point: THREE.Vector3): ScreenPoint => {
        const { x, y } = this.projection.copy(point).project(this.camera);
        return { x: rect.left + (x * 0.5 + 0.5) * rect.width, y: rect.top + (0.5 - y * 0.5) * rect.height };
      };
      return {
        targets: Array.from(this.anchors, ([id, anchor]) => ({ id, ...project(anchor) })),
        terminalQuad: {
          tl: project(this.terminalCorners.tl), tr: project(this.terminalCorners.tr),
          br: project(this.terminalCorners.br), bl: project(this.terminalCorners.bl),
        },
      };
    }
  }

  dispose(): void {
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
