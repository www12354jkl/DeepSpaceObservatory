import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/newsreader/400.css';
import '@fontsource/newsreader/500.css';
import '@fontsource/newsreader/400-italic.css';
import './styles/tokens.css';
import './uranusLab.css';

import * as THREE from 'three';
import {
  PROCEDURAL_URANUS_FRAGMENT,
  PROCEDURAL_URANUS_VERTEX,
} from './scene/shaders/proceduralUranus';
import {
  ATMOSPHERE_FRAGMENT_SHADER,
  MOON_FRAGMENT_SHADER,
  PLANET_VERTEX_SHADER,
  URANUS_RING_FRAGMENT_SHADER,
  URANUS_RING_VERTEX_SHADER,
  URANUS_SURFACE_FRAGMENT_SHADER,
} from './scene/shaders/planetShaders';

type ViewMode = 'pure' | 'split';

interface SliderConfig {
  id: 'bandDepth' | 'polarHood' | 'storms' | 'windSpeed' | 'limbHaze' | 'ringShadow';
  uniform: 'uBandDepth' | 'uPolarHood' | 'uStorms' | 'uWindSpeed' | 'uLimbHaze' | 'uRingShadow';
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

const SLIDERS: readonly SliderConfig[] = [
  { id: 'bandDepth', uniform: 'uBandDepth', label: 'Band Depth', min: 0.3, max: 1.8, step: 0.02, defaultValue: 1.0 },
  { id: 'polarHood', uniform: 'uPolarHood', label: 'Polar Hood', min: 0.0, max: 1.8, step: 0.02, defaultValue: 1.0 },
  { id: 'storms', uniform: 'uStorms', label: 'Methane Storms', min: 0.0, max: 2.0, step: 0.02, defaultValue: 1.0 },
  { id: 'windSpeed', uniform: 'uWindSpeed', label: 'Wind Speed', min: 0.0, max: 3.0, step: 0.05, defaultValue: 1.0 },
  { id: 'limbHaze', uniform: 'uLimbHaze', label: 'Limb Haze', min: 0.0, max: 2.0, step: 0.02, defaultValue: 1.0 },
  { id: 'ringShadow', uniform: 'uRingShadow', label: 'Ring Shadow', min: 0.0, max: 1.0, step: 0.02, defaultValue: 1.0 },
];

const deg = THREE.MathUtils.degToRad;

// Exact axial tilt & vertical ring plane orientation matching SolarEngine.ts (97.77° sideways spin).
const URANUS_TILT_RAD = deg(90 - 97.77);
const URANUS_RING_EULER = new THREE.Euler(deg(-6), deg(66), URANUS_TILT_RAD, 'ZYX');
const URANUS_MOON_ORBIT_EULER = new THREE.Euler(deg(-4), deg(44), URANUS_TILT_RAD, 'ZYX');
// Phase-aligned spin around Uranus's +Y axis so bright polar-collar plumes, mid-lat plume,
// and the smoky dark spot present gracefully across both Axial and Polar Hood vantages.
const URANUS_INITIAL_SPIN = 2.95;

const URANUS_HALO_SCALE = 1.035;
const URANUS_RIM_COLOR = 0x87dce5;
const URANUS_RING_OUTER = 1.83;
const URANUS_MOON_ORBIT_RADIUS = 1.94;
const URANUS_MOON_SPEED = 0.045;

const MOON_SPECS = [
  { phase: 138, size: 0.043, ice: 0xd0f0f4 }, // Titania
  { phase: 38, size: 0.039, ice: 0xe2f8fa },  // Ariel
  { phase: -44, size: 0.035, ice: 0xbce6ee }, // Miranda
] as const;

// Compute Uranus's exact +Y spin axis (= ring normal) in world space for the JWST Polar Hood bullseye.
const RING_QUAT = new THREE.Quaternion().setFromEuler(URANUS_RING_EULER);
const MOON_ORBIT_QUAT = new THREE.Quaternion().setFromEuler(URANUS_MOON_ORBIT_EULER);
const URANUS_AXIS_WORLD = new THREE.Vector3(0, 0, 1).applyQuaternion(RING_QUAT).normalize();
const GLOBE_BASE_QUAT = new THREE.Quaternion()
  .setFromUnitVectors(new THREE.Vector3(0, 1, 0), URANUS_AXIS_WORLD)
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), URANUS_INITIAL_SPIN));

// Fixed world-space solar vector (~30° elevation above the ring plane, front-upper-right):
// - Illuminates the +Y northern polar hood like JWST 2023 while keeping a deep indigo terminator arc.
// - Projects all 8 narrow rings (1.365..1.795) cleanly across the sunlit southern mid-latitudes.
// - Slices Uranus's eclipse shadow visibly across the rear ε-ring arc.
const SUN_DIRECTION_WORLD = new THREE.Vector3(0.26, 0.68, 0.68).normalize();

interface CameraPreset {
  id: 'axial' | 'polar' | 'closeup';
  label: string;
  subtitle: string;
  yaw: number;
  pitch: number;
  distance: number;
  targetY: number;
  targetRight?: number;
  fitRadiusH?: number;
  fitRadiusV?: number;
}

const POLAR_YAW = Math.atan2(URANUS_AXIS_WORLD.x, URANUS_AXIS_WORLD.z) - deg(1.1);
const POLAR_PITCH = Math.asin(URANUS_AXIS_WORLD.y) + deg(1.6);

const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'axial',
    label: '97.7° Axial',
    subtitle: '97.7° Axial — Sideways vertical rings, cast shadows & icy moons · Drag to orbit',
    yaw: 0,
    pitch: deg(6),
    distance: 6.8,
    targetY: 0,
    fitRadiusH: 1.56,
    fitRadiusV: 2.02,
  },
  {
    id: 'polar',
    label: 'Polar Hood',
    subtitle: 'Polar Hood (JWST 2023) — Bullseye sunlit polar collar, plumes & full 8-ring iris',
    yaw: POLAR_YAW,
    pitch: POLAR_PITCH,
    distance: 6.4,
    targetY: 0,
    fitRadiusH: URANUS_RING_OUTER + 0.04,
    fitRadiusV: URANUS_RING_OUTER + 0.04,
  },
  {
    id: 'closeup',
    label: 'Limb & Storms',
    subtitle: 'Limb & Storms — Curved opalescent limb, slicing rings, plumes & dark spot',
    yaw: deg(2),
    pitch: deg(10),
    distance: 3.35,
    targetY: 0.05,
    targetRight: 0.38,
  },
];

const MIN_PITCH = deg(-82);
const MAX_PITCH = deg(82);
const MIN_DISTANCE = 1.44;
const MAX_DISTANCE = 18.0;
const BASE_FOV = 34;

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createStarfieldAssets(): {
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
} {
  const count = 1900;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  // Deterministic PRNG for reproducible outer-solar-system sky across reloads.
  let seed = 0x51a7c93d;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const palette = [
    new THREE.Color(0xd2f1f8),
    new THREE.Color(0xf0f8fc),
    new THREE.Color(0xbce2f2),
    new THREE.Color(0xdbe8ff),
    new THREE.Color(0xeef3fa),
  ];

  for (let i = 0; i < count; i += 1) {
    const u = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const sqrtOneMinusU2 = Math.sqrt(Math.max(0, 1 - u * u));
    const r = 58 + rand() * 36;

    positions[i * 3] = r * sqrtOneMinusU2 * Math.cos(phi);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * sqrtOneMinusU2 * Math.sin(phi);

    const tint = palette[Math.floor(rand() * palette.length)]!;
    const hero = i < Math.floor(count * 0.05);
    const brightness = hero ? 0.72 + rand() * 0.28 : 0.18 + Math.pow(rand(), 1.85) * 0.48;
    colors[i * 3] = tint.r * brightness;
    colors[i * 3 + 1] = tint.g * brightness;
    colors[i * 3 + 2] = tint.b * brightness;
    sizes[i] = hero ? 2.5 + rand() * 1.45 : 1.35 + rand() * 1.1;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  // Minimal GLSL starfield avoids PointsMaterial chunk bloat and draws crisp soft circular stars.
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      uniform float uPixelRatio;
      varying vec3 vColor;
      void main() {
        vColor = aColor;
        gl_PointSize = aSize * uPixelRatio;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float alpha = (1.0 - smoothstep(0.08, 0.5, d)) * 0.92;
        if (alpha <= 0.01) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  return { geometry, material };
}

function createMoonOrbitGeometry(): THREE.BufferGeometry {
  const segments = 160;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    points.push(
      new THREE.Vector3(
        Math.cos(a) * URANUS_MOON_ORBIT_RADIUS,
        Math.sin(a) * URANUS_MOON_ORBIT_RADIUS,
        0,
      ).applyQuaternion(MOON_ORBIT_QUAT),
    );
  }
  return new THREE.BufferGeometry().setFromPoints(points);
}

function effectiveFovForAspect(aspect: number): number {
  if (aspect >= 1.15) return BASE_FOV;
  // Gently widen vertical FOV on narrow portrait viewports so vertical rings & moons remain framed.
  const t = clamp((1.15 - aspect) / 0.72, 0, 1);
  return THREE.MathUtils.lerp(BASE_FOV, 50, t);
}

function computePresetDistance(preset: CameraPreset, aspect: number, fovDeg: number): number {
  const fitH = preset.fitRadiusH ?? 0;
  const fitV = preset.fitRadiusV ?? 0;
  if (fitH <= 0 && fitV <= 0) return preset.distance;

  const halfVFovTan = Math.tan(deg(fovDeg) * 0.5);
  const halfHFovTan = halfVFovTan * Math.max(0.35, aspect);
  const hTarget = aspect < 0.9 ? 0.85 : 0.78;
  const vTarget = aspect < 0.9 ? 0.72 : preset.id === 'polar' ? 0.81 : 0.79;

  const minFitH = fitH > 0 ? fitH / Math.max(0.08, halfHFovTan * hTarget) : 0;
  const minFitV = fitV > 0 ? fitV / Math.max(0.08, halfVFovTan * vTarget) : 0;
  return clamp(Math.max(preset.distance, minFitH, minFitV), MIN_DISTANCE, MAX_DISTANCE);
}

interface MoonInstance {
  mesh: THREE.Mesh;
  phase: number;
}

function boot(): void {
  const canvas = getEl<HTMLCanvasElement>('uranus-canvas');
  const splitLayer = getEl<HTMLElement>('split-layer');
  const splitDivider = getEl<HTMLElement>('split-divider');
  const presetRail = getEl<HTMLElement>('preset-rail');
  const presetSubtitle = getEl<HTMLElement>('preset-subtitle');
  const sliderList = getEl<HTMLElement>('slider-list');
  const fpsValue = getEl<HTMLElement>('fps-value');
  const msValue = getEl<HTMLElement>('ms-value');
  const hideUiBtn = getEl<HTMLButtonElement>('hide-ui-btn');
  const showUiBtn = getEl<HTMLButtonElement>('show-ui-btn');
  const controlsToggle = getEl<HTMLButtonElement>('controls-toggle');
  const controlsPanel = getEl<HTMLElement>('controls-panel');
  const resetBtn = getEl<HTMLButtonElement>('reset-btn');
  const playToggleBar = getEl<HTMLButtonElement>('play-toggle-bar');
  const playTogglePanel = getEl<HTMLButtonElement>('play-toggle-panel');
  const playLabelPanel = getEl<HTMLElement>('play-label-panel');
  const playIconPause = getEl<HTMLElement>('play-icon-pause');
  const playIconPlay = getEl<HTMLElement>('play-icon-play');
  const ringsToggle = getEl<HTMLButtonElement>('rings-toggle');
  const moonsToggle = getEl<HTMLButtonElement>('moons-toggle');
  const errorBox = getEl<HTMLElement>('webgl-error');
  const errorText = getEl<HTMLElement>('webgl-error-text');

  const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-btn'));
  const resButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.res-btn'));

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery.matches;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    errorBox.hidden = false;
    errorText.textContent = err instanceof Error ? err.message : 'WebGL context creation failed.';
    return;
  }

  renderer.setClearColor(0x02060b, 1);
  renderer.autoClear = false;
  // Same colorspace contract as SolarEngine: shaders output sRGB via #include <colorspace_fragment>.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 160);

  // Reusable math temporaries for zero-GC per-frame coordinate-space sync.
  const invCameraQuat = new THREE.Quaternion();
  const invGlobeQuat = new THREE.Quaternion();

  // Shared GPU geometries across V2 (Procedural 3D GLSL) & V1 (Legacy UV Sine) scenes.
  const globeGeometry = new THREE.SphereGeometry(1, 144, 96);
  const ringsGeometry = new THREE.RingGeometry(1.30, URANUS_RING_OUTER, 256);
  const moonGeometry = new THREE.SphereGeometry(1, 28, 20);
  const moonOrbitGeometry = createMoonOrbitGeometry();
  const starAssets = createStarfieldAssets();

  // Shared lighting & animation uniforms across three coordinate frames:
  //   - sharedSunWorld -> URANUS_RING_FRAGMENT_SHADER (world space)
  //   - sharedSunView  -> PROCEDURAL_URANUS_FRAGMENT, URANUS_SURFACE_FRAGMENT_SHADER,
  //                       ATMOSPHERE_FRAGMENT_SHADER, MOON_FRAGMENT_SHADER (view space)
  //   - sharedSunLocal -> PROCEDURAL_URANUS_FRAGMENT (Uranus local space, +Y = spin pole)
  const sharedSunWorld = { value: SUN_DIRECTION_WORLD.clone() };
  const sharedSunView = { value: SUN_DIRECTION_WORLD.clone() };
  const sharedSunLocal = { value: SUN_DIRECTION_WORLD.clone() };
  const sharedClock = { value: 0 };
  const sharedRim = { value: new THREE.Color(URANUS_RIM_COLOR) };
  const sharedRimGain = { value: 1.0 };

  const proceduralUniforms: Record<string, THREE.IUniform> = {
    light: sharedSunView,
    rim: sharedRim,
    rimGain: sharedRimGain,
    clock: sharedClock,
    sunLocal: sharedSunLocal,
    uBandDepth: { value: 1.0 },
    uPolarHood: { value: 1.0 },
    uStorms: { value: 1.0 },
    uWindSpeed: { value: 1.0 },
    uLimbHaze: { value: 1.0 },
    uRingShadow: { value: 1.0 },
  };

  const legacyUniforms: Record<string, THREE.IUniform> = {
    light: sharedSunView,
    rim: sharedRim,
    rimGain: sharedRimGain,
  };

  const atmosphereUniforms: Record<string, THREE.IUniform> = {
    light: sharedSunView,
    rim: sharedRim,
    surfaceRatio: { value: 1 / URANUS_HALO_SCALE },
    rimGain: sharedRimGain,
  };

  const ringUniforms: Record<string, THREE.IUniform> = {
    sunDirection: sharedSunWorld,
    planetRadius: { value: 1.0 },
    timelineDirection: { value: new THREE.Vector2(1, 0) },
    timelineStrength: { value: 0.0 },
    flowSeconds: sharedClock,
    flowStrength: { value: 1.0 },
  };

  const proceduralMaterial = new THREE.ShaderMaterial({
    uniforms: proceduralUniforms,
    vertexShader: PROCEDURAL_URANUS_VERTEX,
    fragmentShader: PROCEDURAL_URANUS_FRAGMENT,
  });
  proceduralMaterial.uniforms.light = sharedSunView;
  proceduralMaterial.uniforms.rim = sharedRim;
  proceduralMaterial.uniforms.rimGain = sharedRimGain;
  proceduralMaterial.uniforms.clock = sharedClock;
  proceduralMaterial.uniforms.sunLocal = sharedSunLocal;

  const legacyMaterial = new THREE.ShaderMaterial({
    uniforms: legacyUniforms,
    vertexShader: PLANET_VERTEX_SHADER,
    fragmentShader: URANUS_SURFACE_FRAGMENT_SHADER,
  });
  legacyMaterial.uniforms.light = sharedSunView;
  legacyMaterial.uniforms.rim = sharedRim;
  legacyMaterial.uniforms.rimGain = sharedRimGain;

  const atmosphereMaterial = new THREE.ShaderMaterial({
    uniforms: atmosphereUniforms,
    vertexShader: PLANET_VERTEX_SHADER,
    fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
  atmosphereMaterial.uniforms.light = sharedSunView;
  atmosphereMaterial.uniforms.rim = sharedRim;
  atmosphereMaterial.uniforms.rimGain = sharedRimGain;

  const ringsMaterial = new THREE.ShaderMaterial({
    uniforms: ringUniforms,
    vertexShader: URANUS_RING_VERTEX_SHADER,
    fragmentShader: URANUS_RING_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  ringsMaterial.uniforms.sunDirection = sharedSunWorld;
  ringsMaterial.uniforms.flowSeconds = sharedClock;

  const moonOrbitMaterial = new THREE.LineDashedMaterial({
    color: 0x9cd8db,
    dashSize: 0.055,
    gapSize: 0.075,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });

  const moonMaterials = MOON_SPECS.map((spec, index) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        light: sharedSunView,
        ice: { value: new THREE.Color(spec.ice) },
        pattern: { value: index * 1.9 },
      },
      vertexShader: PLANET_VERTEX_SHADER,
      fragmentShader: MOON_FRAGMENT_SHADER,
    });
    mat.uniforms.light = sharedSunView;
    return mat;
  });

  function buildStage(surfaceMaterial: THREE.ShaderMaterial): {
    scene: THREE.Scene;
    globe: THREE.Mesh;
    rings: THREE.Mesh;
    moonsGroup: THREE.Group;
    moons: MoonInstance[];
  } {
    const scene = new THREE.Scene();

    const stars = new THREE.Points(starAssets.geometry, starAssets.material);
    stars.renderOrder = -1;

    const globe = new THREE.Mesh(globeGeometry, surfaceMaterial);
    globe.quaternion.copy(GLOBE_BASE_QUAT);
    globe.renderOrder = 0;

    const halo = new THREE.Mesh(globeGeometry, atmosphereMaterial);
    halo.scale.setScalar(URANUS_HALO_SCALE);
    halo.renderOrder = 1;

    const rings = new THREE.Mesh(ringsGeometry, ringsMaterial);
    rings.quaternion.copy(RING_QUAT);
    rings.renderOrder = 2;

    const moonsGroup = new THREE.Group();
    const orbitLine = new THREE.Line(moonOrbitGeometry, moonOrbitMaterial);
    orbitLine.computeLineDistances();
    orbitLine.renderOrder = 0;
    moonsGroup.add(orbitLine);

    const moons: MoonInstance[] = MOON_SPECS.map((spec, index) => {
      const mesh = new THREE.Mesh(moonGeometry, moonMaterials[index]!);
      mesh.scale.setScalar(spec.size);
      mesh.renderOrder = 0;
      moonsGroup.add(mesh);
      return { mesh, phase: deg(spec.phase) };
    });

    scene.add(stars, globe, halo, rings, moonsGroup);
    return { scene, globe, rings, moonsGroup, moons };
  }

  // Left / Primary scene: Procedural V2 (3D GLSL)
  const proceduralStage = buildStage(proceduralMaterial);
  // Right Split-Compare scene: Legacy V1 (UV Sine)
  const legacyStage = buildStage(legacyMaterial);

  const initialPreset = CAMERA_PRESETS[0]!;
  const initialAspect = window.innerWidth / Math.max(1, window.innerHeight);
  const initialFov = effectiveFovForAspect(initialAspect);
  const initialDistance = computePresetDistance(initialPreset, initialAspect, initialFov);

  const state = {
    mode: 'pure' as ViewMode,
    splitRatio: 0.5,
    resScale: 1.0,
    uiHidden: false,
    drawerOpen: false,
    paused: reducedMotion,
    ringsVisible: true,
    moonsVisible: true,
    activePreset: initialPreset,
    clock: 0,
    cssWidth: window.innerWidth,
    cssHeight: window.innerHeight,
    yaw: initialPreset.yaw,
    pitch: initialPreset.pitch,
    distance: initialDistance,
    targetX: 0,
    targetY: initialPreset.targetY,
    targetZ: 0,
    targetYaw: initialPreset.yaw,
    targetPitch: initialPreset.pitch,
    targetDistance: initialDistance,
    targetTargetX: 0,
    targetTargetY: initialPreset.targetY,
    targetTargetZ: 0,
    draggingSplit: false,
    draggingOrbit: false,
    pinchStartDist: 0,
    pinchStartZoom: initialDistance,
  };

  const activePointers = new Map<number, { x: number; y: number }>();
  const sliderInputs = new Map<SliderConfig['id'], HTMLInputElement>();
  const sliderOutputs = new Map<SliderConfig['id'], HTMLSpanElement>();
  const presetButtons = new Map<CameraPreset['id'], HTMLButtonElement>();

  let rafId = 0;
  let disposed = false;
  let needsRender = true;
  let lastNow = performance.now();
  let sampleStart = lastNow;
  let sampleFrames = 0;
  let sampleDtSum = 0;
  let consecutiveSlowFrames = 0;

  function syncLightingSpaces(): void {
    // 1. World-space sun direction for URANUS_RING_FRAGMENT_SHADER
    sharedSunWorld.value.copy(SUN_DIRECTION_WORLD);
    // 2. View-space sun direction for surface, legacy surface, atmosphere & moon shaders
    invCameraQuat.copy(camera.quaternion).invert();
    sharedSunView.value.copy(SUN_DIRECTION_WORLD).applyQuaternion(invCameraQuat).normalize();
    // 3. Uranus local-space sun direction (+Y = spin pole, y = 0 = ring plane) for cast ring shadows
    invGlobeQuat.copy(proceduralStage.globe.quaternion).invert();
    sharedSunLocal.value.copy(SUN_DIRECTION_WORLD).applyQuaternion(invGlobeQuat).normalize();
  }

  function updateMoonsTransform(): void {
    const stages = [proceduralStage, legacyStage];
    for (const stage of stages) {
      for (const moon of stage.moons) {
        const angle = moon.phase + state.clock * URANUS_MOON_SPEED;
        moon.mesh.position
          .set(Math.cos(angle) * URANUS_MOON_ORBIT_RADIUS, Math.sin(angle) * URANUS_MOON_ORBIT_RADIUS, 0)
          .applyQuaternion(MOON_ORBIT_QUAT);
        moon.mesh.rotation.y = angle;
      }
    }
  }

  function updateCameraTransform(): void {
    const cosPitch = Math.cos(state.pitch);
    const x = state.targetX + state.distance * cosPitch * Math.sin(state.yaw);
    const y = state.targetY + state.distance * Math.sin(state.pitch);
    const z = state.targetZ + state.distance * cosPitch * Math.cos(state.yaw);
    camera.position.set(x, y, z);
    camera.lookAt(state.targetX, state.targetY, state.targetZ);
    syncLightingSpaces();
  }

  function applyPresetTarget(preset: CameraPreset, aspect: number): void {
    // Shift close-up framing subtly left on wide viewports so the right-hand Controls drawer stays clear.
    const rightOffset = aspect >= 1.1 ? (preset.targetRight ?? 0) : 0;
    state.targetTargetX = rightOffset * Math.cos(preset.yaw);
    state.targetTargetY = preset.targetY;
    state.targetTargetZ = -rightOffset * Math.sin(preset.yaw);
  }

  function syncSliderVisual(input: HTMLInputElement, cfg: SliderConfig, value: number): void {
    const pct = ((value - cfg.min) / (cfg.max - cfg.min)) * 100;
    input.style.setProperty('--pct', `${pct.toFixed(2)}%`);
    const out = sliderOutputs.get(cfg.id);
    if (out) out.textContent = value.toFixed(2);
  }

  function applyShaderParam(cfg: SliderConfig, value: number): void {
    const clamped = clamp(value, cfg.min, cfg.max);
    proceduralUniforms[cfg.uniform]!.value = clamped;
    const input = sliderInputs.get(cfg.id);
    if (input) {
      input.value = String(clamped);
      syncSliderVisual(input, cfg, clamped);
    }
    needsRender = true;
    if (state.paused || reducedMotion) renderFrame();
  }

  // Build ice-cyan diamond sliders dynamically from SLIDERS config
  for (const cfg of SLIDERS) {
    const row = document.createElement('div');
    row.className = 'slider-row';

    const meta = document.createElement('div');
    meta.className = 'slider-meta';

    const label = document.createElement('label');
    label.htmlFor = `slider-${cfg.id}`;
    label.textContent = cfg.label;

    const valueOut = document.createElement('span');
    valueOut.className = 'slider-value';
    valueOut.textContent = cfg.defaultValue.toFixed(2);

    meta.append(label, valueOut);

    const input = document.createElement('input');
    input.type = 'range';
    input.id = `slider-${cfg.id}`;
    input.className = 'lab-slider';
    input.min = String(cfg.min);
    input.max = String(cfg.max);
    input.step = String(cfg.step);
    input.value = String(cfg.defaultValue);
    input.addEventListener('input', () => {
      applyShaderParam(cfg, Number(input.value));
    });

    sliderInputs.set(cfg.id, input);
    sliderOutputs.set(cfg.id, valueOut);
    syncSliderVisual(input, cfg, cfg.defaultValue);

    row.append(meta, input);
    sliderList.append(row);
  }

  function selectPreset(preset: CameraPreset, immediate = false): void {
    state.activePreset = preset;
    const aspect = state.cssWidth / Math.max(1, state.cssHeight);
    const fov = effectiveFovForAspect(aspect);
    state.targetYaw = preset.yaw;
    state.targetPitch = preset.pitch;
    state.targetDistance = computePresetDistance(preset, aspect, fov);
    applyPresetTarget(preset, aspect);

    if (immediate || reducedMotion) {
      state.yaw = state.targetYaw;
      state.pitch = state.targetPitch;
      state.distance = state.targetDistance;
      state.targetX = state.targetTargetX;
      state.targetY = state.targetTargetY;
      state.targetZ = state.targetTargetZ;
      updateCameraTransform();
    }

    presetSubtitle.textContent = preset.subtitle;
    for (const [id, btn] of presetButtons) {
      const active = id === preset.id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    needsRender = true;
    if (immediate || reducedMotion) renderFrame();
  }

  CAMERA_PRESETS.forEach((preset, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.dataset.preset = preset.id;
    btn.setAttribute('aria-pressed', 'false');
    btn.title = `${preset.label} (${index + 1})`;

    const keyHint = document.createElement('span');
    keyHint.className = 'preset-key';
    keyHint.setAttribute('aria-hidden', 'true');
    keyHint.textContent = String(index + 1);

    const label = document.createElement('span');
    label.className = 'preset-label';
    label.textContent = preset.label;

    btn.append(keyHint, label);
    btn.addEventListener('click', () => selectPreset(preset));

    presetButtons.set(preset.id, btn);
    presetRail.append(btn);
  });

  function setMode(next: ViewMode): void {
    state.mode = next;
    document.body.dataset.mode = next;
    splitLayer.hidden = next !== 'split';
    for (const btn of modeButtons) {
      const active = btn.dataset.mode === next;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (next === 'split') {
      updateDividerDom();
    }
    needsRender = true;
    renderFrame();
  }

  function updateDividerDom(): void {
    const pct = (state.splitRatio * 100).toFixed(2);
    splitDivider.style.left = `${pct}%`;
    splitDivider.setAttribute('aria-valuenow', String(Math.round(state.splitRatio * 100)));
  }

  function setSplitRatio(ratio: number): void {
    state.splitRatio = clamp(ratio, 0.08, 0.92);
    updateDividerDom();
    if (state.mode === 'split') {
      needsRender = true;
      renderFrame();
    }
  }

  function setResScale(scale: number): void {
    state.resScale = scale;
    for (const btn of resButtons) {
      const active = Number(btn.dataset.scale) === scale;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    resize();
    renderFrame();
  }

  function setUiHidden(hidden: boolean): void {
    state.uiHidden = hidden;
    document.body.dataset.ui = hidden ? 'hidden' : 'visible';
    showUiBtn.hidden = !hidden;
    if (hidden) showUiBtn.focus({ preventScroll: true });
    else hideUiBtn.focus({ preventScroll: true });
  }

  function setDrawerOpen(open: boolean): void {
    state.drawerOpen = open;
    controlsPanel.hidden = !open;
    controlsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function syncIdleTelemetry(): void {
    fpsValue.textContent = 'IDLE';
    msValue.textContent = 'static';
    sampleStart = performance.now();
    sampleFrames = 0;
    sampleDtSum = 0;
    consecutiveSlowFrames = 0;
  }

  function setPaused(paused: boolean): void {
    state.paused = paused;
    playToggleBar.classList.toggle('is-paused', paused);
    playToggleBar.setAttribute('aria-pressed', paused ? 'true' : 'false');
    playToggleBar.setAttribute('aria-label', paused ? 'Resume flow animation' : 'Pause flow animation');
    playIconPause.hidden = paused;
    playIconPlay.hidden = !paused;

    playTogglePanel.classList.toggle('is-on', !paused);
    playTogglePanel.setAttribute('aria-pressed', paused ? 'true' : 'false');
    playLabelPanel.textContent = paused ? 'Resume Flow' : 'Pause Flow';
    if (paused) syncIdleTelemetry();
  }

  function setRingsVisible(visible: boolean): void {
    state.ringsVisible = visible;
    proceduralStage.rings.visible = visible;
    legacyStage.rings.visible = visible;
    document.body.dataset.rings = visible ? 'on' : 'off';
    ringsToggle.classList.toggle('is-on', visible);
    ringsToggle.setAttribute('aria-pressed', visible ? 'true' : 'false');
    needsRender = true;
    if (state.paused || reducedMotion) renderFrame();
  }

  function setMoonsVisible(visible: boolean): void {
    state.moonsVisible = visible;
    proceduralStage.moonsGroup.visible = visible;
    legacyStage.moonsGroup.visible = visible;
    document.body.dataset.moons = visible ? 'on' : 'off';
    moonsToggle.classList.toggle('is-on', visible);
    moonsToggle.setAttribute('aria-pressed', visible ? 'true' : 'false');
    needsRender = true;
    if (state.paused || reducedMotion) renderFrame();
  }

  function resetParameters(): void {
    for (const cfg of SLIDERS) {
      applyShaderParam(cfg, cfg.defaultValue);
    }
    if (state.paused || reducedMotion) renderFrame();
  }

  function resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    state.cssWidth = w;
    state.cssHeight = h;

    const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(baseDpr * state.resScale);
    renderer.setSize(w, h, false);

    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    camera.fov = effectiveFovForAspect(aspect);
    camera.updateProjectionMatrix();

    starAssets.material.uniforms.uPixelRatio!.value = baseDpr * state.resScale;

    if (state.activePreset.fitRadiusH || state.activePreset.fitRadiusV) {
      state.targetDistance = computePresetDistance(state.activePreset, aspect, camera.fov);
      if (reducedMotion) state.distance = state.targetDistance;
    }
    applyPresetTarget(state.activePreset, aspect);
    if (reducedMotion) {
      state.targetX = state.targetTargetX;
      state.targetY = state.targetTargetY;
      state.targetZ = state.targetTargetZ;
    }

    updateCameraTransform();
    needsRender = true;
  }

  function renderFrame(): void {
    const w = state.cssWidth;
    const h = state.cssHeight;
    sharedClock.value = state.clock;
    updateMoonsTransform();
    syncLightingSpaces();
    renderer.clear();

    if (state.mode === 'split') {
      const splitX = Math.round(state.splitRatio * w);
      renderer.setScissorTest(true);

      // Left half: Procedural V2 (3D GLSL)
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(0, 0, splitX, h);
      renderer.render(proceduralStage.scene, camera);

      // Right half: Legacy V1 (UV Sine)
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(splitX, 0, Math.max(0, w - splitX), h);
      renderer.render(legacyStage.scene, camera);

      renderer.setScissorTest(false);
    } else {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      renderer.render(proceduralStage.scene, camera);
    }
    needsRender = false;
  }

  // Wire UI buttons
  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      setMode(btn.dataset.mode === 'split' ? 'split' : 'pure');
    });
  }

  for (const btn of resButtons) {
    btn.addEventListener('click', () => {
      setResScale(Number(btn.dataset.scale) || 1);
    });
  }

  hideUiBtn.addEventListener('click', () => setUiHidden(true));
  showUiBtn.addEventListener('click', () => setUiHidden(false));
  controlsToggle.addEventListener('click', () => setDrawerOpen(!state.drawerOpen));
  resetBtn.addEventListener('click', resetParameters);
  playToggleBar.addEventListener('click', () => setPaused(!state.paused));
  playTogglePanel.addEventListener('click', () => setPaused(!state.paused));
  ringsToggle.addEventListener('click', () => setRingsVisible(!state.ringsVisible));
  moonsToggle.addEventListener('click', () => setMoonsVisible(!state.moonsVisible));

  // Split divider drag & keyboard controls
  function pointerToRatio(clientX: number): number {
    return clientX / Math.max(1, window.innerWidth);
  }

  const onDividerPointerDown = (event: PointerEvent) => {
    state.draggingSplit = true;
    splitDivider.classList.add('is-dragging');
    splitDivider.setPointerCapture(event.pointerId);
    setSplitRatio(pointerToRatio(event.clientX));
  };

  const onDividerPointerMove = (event: PointerEvent) => {
    if (!state.draggingSplit) return;
    setSplitRatio(pointerToRatio(event.clientX));
  };

  const onDividerPointerUp = (event: PointerEvent) => {
    if (!state.draggingSplit) return;
    state.draggingSplit = false;
    splitDivider.classList.remove('is-dragging');
    if (splitDivider.hasPointerCapture(event.pointerId)) {
      splitDivider.releasePointerCapture(event.pointerId);
    }
  };

  const onDividerKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 0.08 : 0.02;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSplitRatio(state.splitRatio - step);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSplitRatio(state.splitRatio + step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setSplitRatio(0.08);
    } else if (event.key === 'End') {
      event.preventDefault();
      setSplitRatio(0.92);
    }
  };

  splitDivider.addEventListener('pointerdown', onDividerPointerDown);
  splitDivider.addEventListener('pointermove', onDividerPointerMove);
  splitDivider.addEventListener('pointerup', onDividerPointerUp);
  splitDivider.addEventListener('pointercancel', onDividerPointerUp);
  splitDivider.addEventListener('keydown', onDividerKeyDown);

  // Pointer drag-to-orbit & pinch zoom on canvas
  function twoPointerDistance(): number {
    const vals = Array.from(activePointers.values());
    if (vals.length < 2) return 0;
    return Math.hypot(vals[0]!.x - vals[1]!.x, vals[0]!.y - vals[1]!.y);
  }

  const onCanvasPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    state.draggingOrbit = true;
    canvas.classList.add('is-orbiting');
    if (activePointers.size === 2) {
      state.pinchStartDist = twoPointerDistance();
      state.pinchStartZoom = state.targetDistance;
    }
  };

  const onCanvasPointerMove = (event: PointerEvent) => {
    if (!activePointers.has(event.pointerId)) return;
    const prev = activePointers.get(event.pointerId)!;
    const dx = event.clientX - prev.x;
    const dy = event.clientY - prev.y;
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointers.size === 2 && state.pinchStartDist > 4) {
      const distNow = twoPointerDistance();
      const ratio = state.pinchStartDist / Math.max(4, distNow);
      state.targetDistance = clamp(state.pinchStartZoom * ratio, MIN_DISTANCE, MAX_DISTANCE);
      if (reducedMotion) {
        state.distance = state.targetDistance;
        updateCameraTransform();
        renderFrame();
      }
      return;
    }

    if (activePointers.size === 1) {
      const zoomScale = clamp(state.distance / 5.5, 0.35, 1.15);
      state.targetYaw -= dx * 0.0062 * zoomScale;
      state.targetPitch = clamp(state.targetPitch + dy * 0.0054 * zoomScale, MIN_PITCH, MAX_PITCH);
      if (reducedMotion) {
        state.yaw = state.targetYaw;
        state.pitch = state.targetPitch;
        updateCameraTransform();
        renderFrame();
      }
    }
  };

  const onCanvasPointerUp = (event: PointerEvent) => {
    activePointers.delete(event.pointerId);
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    if (activePointers.size < 2) {
      state.pinchStartDist = 0;
    }
    if (activePointers.size === 0) {
      state.draggingOrbit = false;
      canvas.classList.remove('is-orbiting');
    }
  };

  const onCanvasWheel = (event: WheelEvent) => {
    event.preventDefault();
    const factor = Math.exp(event.deltaY * 0.0012);
    state.targetDistance = clamp(state.targetDistance * factor, MIN_DISTANCE, MAX_DISTANCE);
    if (reducedMotion) {
      state.distance = state.targetDistance;
      updateCameraTransform();
      renderFrame();
    }
  };

  canvas.addEventListener('pointerdown', onCanvasPointerDown);
  canvas.addEventListener('pointermove', onCanvasPointerMove);
  canvas.addEventListener('pointerup', onCanvasPointerUp);
  canvas.addEventListener('pointercancel', onCanvasPointerUp);
  canvas.addEventListener('wheel', onCanvasWheel, { passive: false });

  // Global keyboard shortcuts (S / H / Space / 1-3)
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
    if (isEditable) return;

    const lower = event.key.toLowerCase();
    if (lower === 'h') {
      event.preventDefault();
      setUiHidden(!state.uiHidden);
      return;
    }
    if (lower === 's') {
      event.preventDefault();
      setMode(state.mode === 'pure' ? 'split' : 'pure');
      return;
    }
    if (event.code === 'Space' && tag !== 'BUTTON' && tag !== 'A' && target !== splitDivider) {
      event.preventDefault();
      setPaused(!state.paused);
      return;
    }
    if (/^[1-3]$/.test(event.key)) {
      const preset = CAMERA_PRESETS[Number(event.key) - 1];
      if (preset) selectPreset(preset);
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const onResize = () => {
    resize();
    renderFrame();
  };
  window.addEventListener('resize', onResize);

  const onMotionChange = (event: MediaQueryListEvent) => {
    reducedMotion = event.matches;
    if (reducedMotion) {
      state.yaw = state.targetYaw;
      state.pitch = state.targetPitch;
      state.distance = state.targetDistance;
      state.targetX = state.targetTargetX;
      state.targetY = state.targetTargetY;
      state.targetZ = state.targetTargetZ;
      setPaused(true);
      updateCameraTransform();
      renderFrame();
    }
  };
  reducedMotionQuery.addEventListener('change', onMotionChange);

  const onVisibilityChange = () => {
    lastNow = performance.now();
    sampleStart = lastNow;
    sampleFrames = 0;
    sampleDtSum = 0;
    consecutiveSlowFrames = 0;
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const onContextLost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(rafId);
    errorBox.hidden = false;
    errorText.textContent = 'WebGL context was lost. Reload or switch tabs back to restore rendering.';
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  // Animation loop with exponential orbit damping & anti-throttle FPS guard
  function tick(now: number): void {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    const rawDt = now - lastNow;
    lastNow = now;
    const dt = Math.min(rawDt * 0.001, 0.1);

    let dirty = needsRender;
    if (!state.paused && !reducedMotion) {
      state.clock += dt;
      dirty = true;
    }

    const blend = reducedMotion ? 1 : 1 - Math.exp(-dt * 7.5);
    const dyaw = state.targetYaw - state.yaw;
    const dpitch = state.targetPitch - state.pitch;
    const ddist = state.targetDistance - state.distance;
    const dtx = state.targetTargetX - state.targetX;
    const dty = state.targetTargetY - state.targetY;
    const dtz = state.targetTargetZ - state.targetZ;

    if (
      Math.abs(dyaw) > 0.00025 ||
      Math.abs(dpitch) > 0.00025 ||
      Math.abs(ddist) > 0.0005 ||
      Math.abs(dtx) > 0.0003 ||
      Math.abs(dty) > 0.0003 ||
      Math.abs(dtz) > 0.0003
    ) {
      state.yaw += dyaw * blend;
      state.pitch += dpitch * blend;
      state.distance += ddist * blend;
      state.targetX += dtx * blend;
      state.targetY += dty * blend;
      state.targetZ += dtz * blend;
      updateCameraTransform();
      dirty = true;
    } else if (
      state.yaw !== state.targetYaw ||
      state.pitch !== state.targetPitch ||
      state.distance !== state.targetDistance ||
      state.targetX !== state.targetTargetX ||
      state.targetY !== state.targetTargetY ||
      state.targetZ !== state.targetTargetZ
    ) {
      state.yaw = state.targetYaw;
      state.pitch = state.targetPitch;
      state.distance = state.targetDistance;
      state.targetX = state.targetTargetX;
      state.targetY = state.targetTargetY;
      state.targetZ = state.targetTargetZ;
      updateCameraTransform();
      dirty = true;
    }

    if (dirty) {
      renderFrame();

      if (!state.paused && !reducedMotion && !document.hidden) {
        // Skip isolated wake-up / background-throttle spikes (>80 ms) while still reporting
        // genuine sustained slowdowns (3+ consecutive slow frames).
        if (rawDt > 250) {
          sampleStart = now;
          sampleFrames = 0;
          sampleDtSum = 0;
          consecutiveSlowFrames = 0;
        } else if (rawDt > 80 && consecutiveSlowFrames < 2) {
          consecutiveSlowFrames += 1;
        } else {
          if (rawDt > 80) consecutiveSlowFrames += 1;
          else consecutiveSlowFrames = 0;
          sampleFrames += 1;
          sampleDtSum += rawDt;
          if (now - sampleStart >= 480) {
            const avgMs = sampleDtSum / Math.max(1, sampleFrames);
            const fps = Math.round(1000 / Math.max(0.1, avgMs));
            fpsValue.textContent = String(fps);
            msValue.textContent = `${avgMs.toFixed(1)} ms`;
            sampleStart = now;
            sampleFrames = 0;
            sampleDtSum = 0;
          }
        }
      }
    } else if (state.paused || reducedMotion) {
      sampleStart = now;
      sampleFrames = 0;
      sampleDtSum = 0;
      consecutiveSlowFrames = 0;
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);

    canvas.removeEventListener('pointerdown', onCanvasPointerDown);
    canvas.removeEventListener('pointermove', onCanvasPointerMove);
    canvas.removeEventListener('pointerup', onCanvasPointerUp);
    canvas.removeEventListener('pointercancel', onCanvasPointerUp);
    canvas.removeEventListener('wheel', onCanvasWheel);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    splitDivider.removeEventListener('pointerdown', onDividerPointerDown);
    splitDivider.removeEventListener('pointermove', onDividerPointerMove);
    splitDivider.removeEventListener('pointerup', onDividerPointerUp);
    splitDivider.removeEventListener('pointercancel', onDividerPointerUp);
    splitDivider.removeEventListener('keydown', onDividerKeyDown);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    reducedMotionQuery.removeEventListener('change', onMotionChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);

    globeGeometry.dispose();
    ringsGeometry.dispose();
    moonGeometry.dispose();
    moonOrbitGeometry.dispose();
    starAssets.geometry.dispose();
    starAssets.material.dispose();
    proceduralMaterial.dispose();
    legacyMaterial.dispose();
    atmosphereMaterial.dispose();
    ringsMaterial.dispose();
    moonOrbitMaterial.dispose();
    for (const mat of moonMaterials) mat.dispose();
    renderer.dispose();
  }

  window.addEventListener('pagehide', dispose, { once: true });

  // Initial sync & first frame
  setPaused(reducedMotion);
  setRingsVisible(true);
  setMoonsVisible(true);
  selectPreset(initialPreset, true);
  setMode('pure');
  resize();
  renderFrame();
  rafId = requestAnimationFrame(tick);
}

boot();
