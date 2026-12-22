import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/newsreader/400.css';
import '@fontsource/newsreader/500.css';
import '@fontsource/newsreader/400-italic.css';
import './styles/tokens.css';
import './saturnLab.css';

import * as THREE from 'three';
import { PROCEDURAL_SATURN_FRAGMENT } from '@/scene/shaders/proceduralSaturn';
import { createRingProfile } from '@/scene/SaturnScene';
import { saturnRings, saturnSurface, saturnVertex } from '@/scene/shaders/saturn';

type ViewMode = 'pure' | 'split';

interface SliderConfig {
  id: 'bandContrast' | 'turbulence' | 'windSpeed' | 'hexagon' | 'ringShadow';
  uniform: 'uBandContrast' | 'uTurbulence' | 'uWindSpeed' | 'uHexagon' | 'uRingShadow';
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

const SLIDERS: readonly SliderConfig[] = [
  { id: 'bandContrast', uniform: 'uBandContrast', label: 'Band Contrast', min: 0.4, max: 1.8, step: 0.02, defaultValue: 1.0 },
  { id: 'turbulence', uniform: 'uTurbulence', label: 'Eddy Turbulence', min: 0.2, max: 2.0, step: 0.02, defaultValue: 1.0 },
  { id: 'windSpeed', uniform: 'uWindSpeed', label: 'Wind Speed', min: 0.0, max: 3.0, step: 0.05, defaultValue: 1.0 },
  { id: 'hexagon', uniform: 'uHexagon', label: 'Polar Hexagon', min: 0.0, max: 1.8, step: 0.02, defaultValue: 1.0 },
  { id: 'ringShadow', uniform: 'uRingShadow', label: 'Ring Shadow', min: 0.0, max: 1.0, step: 0.02, defaultValue: 1.0 },
];

interface CameraPreset {
  id: 'horizon' | 'closeup' | 'pole';
  label: string;
  subtitle: string;
  yaw: number;
  pitch: number;
  distance: number;
  targetY: number;
  targetRadial?: number;
  fitRings?: boolean;
}

const deg = THREE.MathUtils.degToRad;

const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'horizon',
    label: '18° Horizon',
    subtitle: '18° Horizon — Golden Cassini rings & eclipse shadow · Drag to orbit',
    yaw: -0.26,
    pitch: deg(18),
    distance: 6.2,
    targetY: 0,
    fitRings: true,
  },
  {
    id: 'closeup',
    label: 'Band Close-Up',
    subtitle: 'Band Close-Up — Sunlit equatorial shear & infinite GLSL crispness',
    yaw: 0.48,
    pitch: deg(10),
    distance: 2.45,
    targetY: 0.14,
  },
  {
    id: 'pole',
    label: 'North Pole',
    subtitle: 'North Pole (76°) — Standing Rossby hexagon & cool slate hood',
    yaw: 0.42,
    pitch: deg(76),
    distance: 4.5,
    targetY: 0,
    targetRadial: 0.14,
    fitRings: true,
  },
];

// Northern-summer solar vector (~21.5° elevation, front-right) so equatorial belts,
// ring shadows across southern latitudes, back-left eclipse, and North Polar Hexagon
// are all sculpted cleanly in one consistent Cassini light rig.
const SUN_DIRECTION = new THREE.Vector3(0.76, 0.37, 0.535).normalize();

const MIN_PITCH = deg(-82);
const MAX_PITCH = deg(82);
const MIN_DISTANCE = 1.42;
const MAX_DISTANCE = 20.0;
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
  const count = 1800;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  // Deterministic PRNG for reproducible observatory sky across reloads.
  let seed = 0x2c1b3c6d;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const palette = [
    new THREE.Color(0xdce8ff),
    new THREE.Color(0xf4f7ff),
    new THREE.Color(0xfff1d8),
    new THREE.Color(0xffdcb2),
    new THREE.Color(0xbcdbff),
  ];

  for (let i = 0; i < count; i += 1) {
    const u = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const sqrtOneMinusU2 = Math.sqrt(Math.max(0, 1 - u * u));
    const r = 56 + rand() * 34;

    positions[i * 3] = r * sqrtOneMinusU2 * Math.cos(phi);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * sqrtOneMinusU2 * Math.sin(phi);

    const tint = palette[Math.floor(rand() * palette.length)]!;
    const hero = i < Math.floor(count * 0.05);
    const brightness = hero ? 0.72 + rand() * 0.28 : 0.18 + Math.pow(rand(), 1.8) * 0.48;
    colors[i * 3] = tint.r * brightness;
    colors[i * 3 + 1] = tint.g * brightness;
    colors[i * 3 + 2] = tint.b * brightness;
    sizes[i] = hero ? 2.6 + rand() * 1.4 : 1.4 + rand() * 1.1;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  // Minimal GLSL starfield avoids PointsMaterial chunk bloat & renders crisp circular stars.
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

function effectiveFovForAspect(aspect: number): number {
  if (aspect >= 1.15) return BASE_FOV;
  // Gently widen vertical FOV on narrow portrait viewports so rings stay framed.
  const t = clamp((1.15 - aspect) / 0.72, 0, 1);
  return THREE.MathUtils.lerp(BASE_FOV, 50, t);
}

function computePresetDistance(preset: CameraPreset, aspect: number, fovDeg: number): number {
  if (!preset.fitRings) return preset.distance;
  const halfVFovTan = Math.tan(deg(fovDeg) * 0.5);
  const halfHFovTan = halfVFovTan * Math.max(0.35, aspect);
  const ringRadius = 2.34;
  // Reserve comfortable horizontal margin on both desktop & portrait screens.
  const horizontalTarget = aspect < 0.9 ? 0.86 : 0.74;
  const minFitHorizontal = ringRadius / Math.max(0.08, halfHFovTan * horizontalTarget);
  // Keep outermost F-ring fully unclipped while pulling North Pole vantage tighter & centered.
  const verticalTarget = preset.id === 'pole' ? 0.945 : 0.66;
  const minFitVertical =
    preset.id === 'pole'
      ? (ringRadius * Math.sin(preset.pitch)) / Math.max(0.08, halfVFovTan * verticalTarget)
      : 1.1 / Math.max(0.08, halfVFovTan * verticalTarget);
  return clamp(Math.max(preset.distance, minFitHorizontal, minFitVertical), MIN_DISTANCE, MAX_DISTANCE);
}

function boot(): void {
  const canvas = getEl<HTMLCanvasElement>('saturn-canvas');
  const splitLayer = getEl<HTMLElement>('split-layer');
  const splitDivider = getEl<HTMLElement>('split-divider');
  const splitRightLabel = getEl<HTMLElement>('split-right-label');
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

  renderer.setClearColor(0x020308, 1);
  renderer.autoClear = false;
  // Same colorspace contract as SolarEngine: shaders handle encoding via #include <colorspace_fragment>.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 160);

  // Shared GPU resources across Pure GLSL & 4K Texture scenes.
  const ringProfile = createRingProfile();
  const globeGeometry = new THREE.SphereGeometry(1, 144, 96);
  const ringsGeometry = new THREE.RingGeometry(1.105, 2.34, 512);
  const starAssets = createStarfieldAssets();

  const sharedSun = { value: SUN_DIRECTION.clone() };
  const sharedClock = { value: 0 };
  const sharedDive = { value: 0 };
  const sharedProfile = { value: ringProfile };

  const proceduralUniforms: Record<string, THREE.IUniform> = {
    sun: sharedSun,
    clock: sharedClock,
    dive: sharedDive,
    profile: sharedProfile,
    uBandContrast: { value: 1.0 },
    uTurbulence: { value: 1.0 },
    uWindSpeed: { value: 1.0 },
    uHexagon: { value: 1.0 },
    uRingShadow: { value: 1.0 },
  };

  const textureUniforms: Record<string, THREE.IUniform> = {
    sun: sharedSun,
    clock: sharedClock,
    dive: sharedDive,
    profile: sharedProfile,
    albedo: { value: null as THREE.Texture | null },
    mapped: { value: false },
  };

  const ringsUniforms: Record<string, THREE.IUniform> = {
    sun: sharedSun,
    clock: sharedClock,
    dive: sharedDive,
    profile: sharedProfile,
    screenHeight: { value: window.innerHeight },
    compact: { value: window.innerWidth <= 720 },
    scan: { value: new THREE.Vector4(0, 0, 0, 0) },
    reveal: { value: 0 },
  };

  const proceduralMaterial = new THREE.ShaderMaterial({
    uniforms: proceduralUniforms,
    vertexShader: saturnVertex,
    fragmentShader: PROCEDURAL_SATURN_FRAGMENT,
  });

  const textureMaterial = new THREE.ShaderMaterial({
    uniforms: textureUniforms,
    vertexShader: saturnVertex,
    fragmentShader: saturnSurface,
  });

  const ringsMaterial = new THREE.ShaderMaterial({
    uniforms: ringsUniforms,
    vertexShader: saturnVertex,
    fragmentShader: saturnRings,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  // Left / Primary scene: Pure GLSL procedural Saturn
  const proceduralScene = new THREE.Scene();
  const proceduralGlobe = new THREE.Mesh(globeGeometry, proceduralMaterial);
  proceduralGlobe.scale.y = 0.9;
  const proceduralRings = new THREE.Mesh(ringsGeometry, ringsMaterial);
  proceduralRings.rotation.x = -Math.PI / 2;
  proceduralRings.renderOrder = 2;
  const proceduralStars = new THREE.Points(starAssets.geometry, starAssets.material);
  proceduralStars.renderOrder = -1;
  proceduralScene.add(proceduralStars, proceduralGlobe, proceduralRings);

  // Right Split-Compare scene: 4K texture Saturn
  const textureScene = new THREE.Scene();
  const textureGlobe = new THREE.Mesh(globeGeometry, textureMaterial);
  textureGlobe.scale.y = 0.9;
  const textureRings = new THREE.Mesh(ringsGeometry, ringsMaterial);
  textureRings.rotation.x = -Math.PI / 2;
  textureRings.renderOrder = 2;
  const textureStars = new THREE.Points(starAssets.geometry, starAssets.material);
  textureStars.renderOrder = -1;
  textureScene.add(textureStars, textureGlobe, textureRings);

  let saturnTexture: THREE.Texture | null = null;
  let textureLoading = false;
  let textureFailed = false;
  const textureLoader = new THREE.TextureLoader();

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

  function updateCameraTransform(): void {
    const cosPitch = Math.cos(state.pitch);
    const x = state.targetX + state.distance * cosPitch * Math.sin(state.yaw);
    const y = state.targetY + state.distance * Math.sin(state.pitch);
    const z = state.targetZ + state.distance * cosPitch * Math.cos(state.yaw);
    camera.position.set(x, y, z);
    camera.lookAt(state.targetX, state.targetY, state.targetZ);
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

  // Build sliders dynamically from SLIDERS config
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
    const radial = preset.targetRadial ?? 0;
    state.targetYaw = preset.yaw;
    state.targetPitch = preset.pitch;
    state.targetDistance = computePresetDistance(preset, aspect, fov);
    state.targetTargetX = radial * Math.sin(preset.yaw);
    state.targetTargetY = preset.targetY;
    state.targetTargetZ = radial * Math.cos(preset.yaw);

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

  function ensureTextureLoaded(): void {
    if (saturnTexture || textureLoading || textureFailed) return;
    textureLoading = true;
    splitRightLabel.textContent = '4K TEXTURE · loading…';
    textureLoader.load(
      '/textures/saturn-4k.webp',
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        saturnTexture = tex;
        textureUniforms.albedo!.value = tex;
        textureUniforms.mapped!.value = true;
        textureLoading = false;
        splitRightLabel.textContent = '4K TEXTURE · saturn-4k.webp';
        needsRender = true;
        renderFrame();
      },
      undefined,
      () => {
        if (disposed) return;
        textureLoading = false;
        textureFailed = true;
        splitRightLabel.textContent = '4K TEXTURE · unavailable';
      },
    );
  }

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
      ensureTextureLoaded();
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
    proceduralRings.visible = visible;
    textureRings.visible = visible;
    document.body.dataset.rings = visible ? 'on' : 'off';
    ringsToggle.classList.toggle('is-on', visible);
    ringsToggle.setAttribute('aria-pressed', visible ? 'true' : 'false');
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

    ringsUniforms.screenHeight!.value = Math.max(1, Math.floor(h * baseDpr * state.resScale));
    ringsUniforms.compact!.value = w <= 720;
    starAssets.material.uniforms.uPixelRatio!.value = baseDpr * state.resScale;

    updateCameraTransform();
    needsRender = true;
  }

  function renderFrame(): void {
    const w = state.cssWidth;
    const h = state.cssHeight;
    sharedClock.value = state.clock;
    renderer.clear();

    if (state.mode === 'split') {
      const splitX = Math.round(state.splitRatio * w);
      renderer.setScissorTest(true);

      // Left half: pure procedural GLSL Saturn
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(0, 0, splitX, h);
      renderer.render(proceduralScene, camera);

      // Right half: 4K texture Saturn
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(splitX, 0, Math.max(0, w - splitX), h);
      renderer.render(textureScene, camera);

      renderer.setScissorTest(false);
    } else {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      renderer.render(proceduralScene, camera);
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
    const dx = vals[0]!.x - vals[1]!.x;
    const dy = vals[0]!.y - vals[1]!.y;
    return Math.hypot(dx, dy);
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
      // Scale angular drag slightly finer when zoomed tightly into cloud bands.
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

  // Animation loop with exponential orbit damping & rolling telemetry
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
        // Ignore isolated background/tab-throttle spikes (>80 ms) while still reporting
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
    starAssets.geometry.dispose();
    starAssets.material.dispose();
    proceduralMaterial.dispose();
    textureMaterial.dispose();
    ringsMaterial.dispose();
    ringProfile.dispose();
    saturnTexture?.dispose();
    renderer.dispose();
  }

  window.addEventListener('pagehide', dispose, { once: true });

  // Initial sync & first frame
  setPaused(reducedMotion);
  setRingsVisible(true);
  selectPreset(initialPreset, true);
  setMode('pure');
  resize();
  renderFrame();
  rafId = requestAnimationFrame(tick);
}

boot();
