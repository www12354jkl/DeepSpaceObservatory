import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/newsreader/400.css';
import '@fontsource/newsreader/500.css';
import '@fontsource/newsreader/400-italic.css';
import './styles/tokens.css';
import './nebulaLab.css';

import * as THREE from 'three';
import {
  createProceduralNebulaSky,
  NEBULA_PRESETS,
  type NebulaWorldPreset,
  type NebulaWorldPresetKey,
} from '@/scene/ProceduralNebula';
import { createNebulaSky } from '@/scene/NebulaSky';

type ViewMode = 'pure' | 'split';

interface SliderConfig {
  id: 'turbulence' | 'dust' | 'rim' | 'flowSpeed' | 'exposure';
  uniform: 'uTurbulence' | 'uDust' | 'uRim' | 'uFlowSpeed' | 'uExposure';
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

const SLIDERS: readonly SliderConfig[] = [
  { id: 'turbulence', uniform: 'uTurbulence', label: 'Turbulence', min: 0.3, max: 1.8, step: 0.02, defaultValue: 1.0 },
  { id: 'dust', uniform: 'uDust', label: 'Dust Pillars', min: 0.2, max: 1.8, step: 0.02, defaultValue: 1.0 },
  { id: 'rim', uniform: 'uRim', label: 'Backlight Rim', min: 0.2, max: 2.0, step: 0.02, defaultValue: 1.0 },
  { id: 'flowSpeed', uniform: 'uFlowSpeed', label: 'Flow Speed', min: 0.0, max: 2.5, step: 0.05, defaultValue: 1.0 },
  { id: 'exposure', uniform: 'uExposure', label: 'Exposure', min: 0.6, max: 1.6, step: 0.02, defaultValue: 1.0 },
];

const WORLD_GLYPHS: Record<NebulaWorldPresetKey, string> = {
  earth: '♁',
  mars: '♂',
  moon: '☾',
  saturn: '♄',
  uranus: '⛢',
};

interface StarPoint {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  phase: number;
  speed: number;
  color: string;
}

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createStarPoints(count: number): StarPoint[] {
  // Deterministic PRNG so layout frames stay reproducible across reloads.
  let seed = 0x5f3759df;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const palette = [
    '228, 238, 255',
    '204, 224, 255',
    '255, 245, 226',
    '255, 226, 192',
    '192, 234, 248',
  ];
  const points: StarPoint[] = [];
  for (let i = 0; i < count; i += 1) {
    const hero = i < Math.floor(count * 0.06);
    const tier = hero ? 1 : rand();
    points.push({
      x: rand(),
      y: rand(),
      radius: hero ? 1.15 + rand() * 0.75 : tier > 0.85 ? 0.85 + rand() * 0.45 : 0.45 + rand() * 0.45,
      alpha: hero ? 0.56 + rand() * 0.28 : 0.16 + rand() * 0.42,
      phase: rand() * Math.PI * 2,
      speed: 0.35 + rand() * 0.9,
      color: palette[Math.floor(rand() * palette.length)]!,
    });
  }
  return points;
}

function boot(): void {
  const nebulaCanvas = getEl<HTMLCanvasElement>('nebula-canvas');
  const starsCanvas = getEl<HTMLCanvasElement>('stars-canvas');
  const starsCtx = starsCanvas.getContext('2d');
  const splitLayer = getEl<HTMLElement>('split-layer');
  const splitDivider = getEl<HTMLElement>('split-divider');
  const splitRightLabel = getEl<HTMLElement>('split-right-label');
  const planetRail = getEl<HTMLElement>('planet-rail');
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
  const starsToggle = getEl<HTMLButtonElement>('stars-toggle');
  const errorBox = getEl<HTMLElement>('webgl-error');
  const errorText = getEl<HTMLElement>('webgl-error-text');

  const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-btn'));
  const resButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.res-btn'));

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery.matches;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: nebulaCanvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    errorBox.hidden = false;
    errorText.textContent = err instanceof Error ? err.message : 'WebGL context creation failed.';
    return;
  }

  renderer.setClearColor(0x000000, 1);
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 0, 0);

  // Place earth far beyond the sunrise fade window (> 6 units) so standalone sky shows pure nebula.
  const farEarth = new THREE.Vector3(0, 0, -10);

  const proceduralScene = new THREE.Scene();
  const proceduralSky = createProceduralNebulaSky(farEarth, {
    standalone: true,
    turbulence: 1.0,
    dust: 1.0,
    rim: 1.0,
    flowSpeed: 1.0,
    exposure: 1.0,
    detail: window.innerWidth <= 640 ? 0.78 : 1.0,
  });
  proceduralScene.add(proceduralSky);

  const textureScene = new THREE.Scene();
  let textureSky: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  let nebulaTexture: THREE.Texture | null = null;
  let textureLoaded = false;
  let textureFailed = false;
  const textureLoader = new THREE.TextureLoader();

  const state = {
    mode: 'pure' as ViewMode,
    splitRatio: 0.5,
    resScale: 1.0,
    uiHidden: false,
    drawerOpen: false,
    paused: reducedMotion,
    starsVisible: true,
    activePreset: NEBULA_PRESETS[0]!,
    clock: 0,
    cssWidth: window.innerWidth,
    cssHeight: window.innerHeight,
    targetCursorX: 0,
    targetCursorY: 0,
    cursorX: 0,
    cursorY: 0,
    pan: NEBULA_PRESETS[0]!.pan,
    targetPan: NEBULA_PRESETS[0]!.pan,
    tint: new THREE.Vector4(...NEBULA_PRESETS[0]!.tint),
    targetTint: new THREE.Vector4(...NEBULA_PRESETS[0]!.tint),
    draggingSplit: false,
  };

  document.body.dataset.stars = state.starsVisible ? 'on' : 'off';

  const sliderInputs = new Map<SliderConfig['id'], HTMLInputElement>();
  const sliderOutputs = new Map<SliderConfig['id'], HTMLSpanElement>();
  const planetButtons = new Map<NebulaWorldPresetKey, HTMLButtonElement>();
  const stars = createStarPoints(260);
  let rafId = 0;
  let disposed = false;
  let lastNow = performance.now();
  let sampleStart = lastNow;
  let sampleFrames = 0;
  let sampleDtSum = 0;

  function syncSliderVisual(input: HTMLInputElement, cfg: SliderConfig, value: number): void {
    const pct = ((value - cfg.min) / (cfg.max - cfg.min)) * 100;
    input.style.setProperty('--pct', `${pct.toFixed(2)}%`);
    const out = sliderOutputs.get(cfg.id);
    if (out) out.textContent = value.toFixed(2);
  }

  function applyShaderParam(cfg: SliderConfig, value: number): void {
    const clamped = clamp(value, cfg.min, cfg.max);
    proceduralSky.material.uniforms[cfg.uniform]!.value = clamped;
    const input = sliderInputs.get(cfg.id);
    if (input) {
      input.value = String(clamped);
      syncSliderVisual(input, cfg, clamped);
    }
    if (state.paused || reducedMotion) renderFrame();
  }

  // Build sliders dynamically from SLIDERS table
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

  // Build 5-planet palette buttons directly from NEBULA_PRESETS
  function selectPreset(preset: NebulaWorldPreset, immediate = false): void {
    state.activePreset = preset;
    state.targetTint.set(...preset.tint);
    state.targetPan = preset.pan;
    if (immediate || reducedMotion) {
      state.tint.copy(state.targetTint);
      state.pan = state.targetPan;
    }
    document.documentElement.style.setProperty('--lab-accent', preset.accent);
    presetSubtitle.textContent = `${preset.label} — ${preset.subtitle}`;
    for (const [key, btn] of planetButtons) {
      const active = key === preset.key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (state.paused || reducedMotion) {
      syncUniforms();
      renderFrame();
    }
  }

  NEBULA_PRESETS.forEach((preset, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'planet-btn';
    btn.dataset.planet = preset.key;
    btn.style.setProperty('--planet-accent', preset.accent);
    btn.setAttribute('aria-pressed', 'false');
    btn.title = `${preset.label}: ${preset.subtitle} (${index + 1})`;

    const glyph = document.createElement('span');
    glyph.className = 'planet-glyph';
    glyph.setAttribute('aria-hidden', 'true');
    glyph.textContent = WORLD_GLYPHS[preset.key];

    const label = document.createElement('span');
    label.className = 'planet-label';
    label.textContent = preset.label;

    const keyHint = document.createElement('span');
    keyHint.className = 'planet-key';
    keyHint.setAttribute('aria-hidden', 'true');
    keyHint.textContent = String(index + 1);

    btn.append(glyph, label, keyHint);
    btn.addEventListener('click', () => selectPreset(preset));

    planetButtons.set(preset.key, btn);
    planetRail.append(btn);
  });

  function ensureTextureSky(): void {
    if (textureSky || textureFailed) return;
    splitRightLabel.textContent = 'CURRENT TEXTURE · loading…';
    nebulaTexture = textureLoader.load(
      '/textures/nebula.webp',
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.MirroredRepeatWrapping;
        tex.wrapT = THREE.MirroredRepeatWrapping;
        tex.colorSpace = THREE.NoColorSpace;
        textureLoaded = true;
        splitRightLabel.textContent = 'CURRENT TEXTURE · nebula.webp';
        syncUniforms();
        renderFrame();
      },
      undefined,
      () => {
        if (disposed) return;
        textureFailed = true;
        splitRightLabel.textContent = 'TEXTURE · unavailable';
      },
    );
    nebulaTexture.wrapS = THREE.MirroredRepeatWrapping;
    nebulaTexture.wrapT = THREE.MirroredRepeatWrapping;
    textureSky = createNebulaSky(nebulaTexture, farEarth);
    textureScene.add(textureSky);
    syncUniforms();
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
      ensureTextureSky();
      updateDividerDom();
    }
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
    if (state.mode === 'split') renderFrame();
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
    if (paused) {
      fpsValue.textContent = 'IDLE';
      msValue.textContent = 'static';
      sampleStart = performance.now();
      sampleFrames = 0;
      sampleDtSum = 0;
    }
  }

  function setStarsVisible(visible: boolean): void {
    state.starsVisible = visible;
    document.body.dataset.stars = visible ? 'on' : 'off';
    starsToggle.classList.toggle('is-on', visible);
    starsToggle.setAttribute('aria-pressed', visible ? 'true' : 'false');
    drawStars(state.clock);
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

    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();

    proceduralSky.material.uniforms.uDetail!.value = w <= 640 ? 0.78 : 1.0;

    if (starsCtx) {
      const starDpr = Math.min(window.devicePixelRatio || 1, 2);
      starsCanvas.width = Math.max(1, Math.floor(w * starDpr));
      starsCanvas.height = Math.max(1, Math.floor(h * starDpr));
      starsCtx.setTransform(starDpr, 0, 0, starDpr, 0, 0);
    }

    syncUniforms();
    drawStars(state.clock);
  }

  function syncUniforms(): void {
    const aspect = state.cssWidth / Math.max(1, state.cssHeight);
    const p = proceduralSky.material.uniforms;
    p.clock!.value = state.clock;
    p.aspect!.value = aspect;
    p.pan!.value = state.pan;
    p.surge!.value = 0;
    (p.cursor!.value as THREE.Vector2).set(state.cursorX, state.cursorY);
    (p.tint!.value as THREE.Vector4).copy(state.tint);

    if (textureSky) {
      const t = textureSky.material.uniforms;
      t.clock!.value = state.clock;
      t.aspect!.value = aspect;
      t.pan!.value = state.pan;
      t.surge!.value = 0;
      (t.cursor!.value as THREE.Vector2).set(state.cursorX, state.cursorY);
      (t.tint!.value as THREE.Vector4).copy(state.tint);
    }
  }

  function drawStars(time: number): void {
    if (!starsCtx || !state.starsVisible) return;
    const w = state.cssWidth;
    const h = state.cssHeight;
    starsCtx.clearRect(0, 0, w, h);

    const driftX = -state.cursorX * 7;
    const driftY = state.cursorY * 5;
    for (const s of stars) {
      const twinkle = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(time * s.speed + s.phase);
      const sx = ((s.x * w + driftX) % w + w) % w;
      const sy = ((s.y * h + driftY) % h + h) % h;
      const alpha = s.alpha * twinkle;
      starsCtx.fillStyle = `rgba(${s.color}, ${alpha.toFixed(3)})`;
      starsCtx.beginPath();
      starsCtx.arc(sx, sy, s.radius, 0, Math.PI * 2);
      starsCtx.fill();
    }
  }

  function renderFrame(): void {
    const w = state.cssWidth;
    const h = state.cssHeight;
    renderer.clear();

    if (state.mode === 'split') {
      const splitX = Math.round(state.splitRatio * w);
      renderer.setScissorTest(true);

      // Left half: pure procedural GLSL nebula
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(0, 0, splitX, h);
      renderer.render(proceduralScene, camera);

      // Right half: existing texture-based nebula.webp
      if (textureSky && textureLoaded) {
        renderer.setViewport(0, 0, w, h);
        renderer.setScissor(splitX, 0, Math.max(0, w - splitX), h);
        renderer.render(textureScene, camera);
      }

      renderer.setScissorTest(false);
    } else {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      renderer.render(proceduralScene, camera);
    }
  }

  // Wire controls
  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mode === 'split' ? 'split' : 'pure';
      setMode(next);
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
  starsToggle.addEventListener('click', () => setStarsVisible(!state.starsVisible));

  // Split divider drag & keyboard control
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

  splitDivider.addEventListener('pointerdown', onDividerPointerDown);
  splitDivider.addEventListener('pointermove', onDividerPointerMove);
  splitDivider.addEventListener('pointerup', onDividerPointerUp);
  splitDivider.addEventListener('pointercancel', onDividerPointerUp);
  splitDivider.addEventListener('keydown', (event: KeyboardEvent) => {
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
  });

  // Subtle damped pointer parallax across viewport
  const onWindowPointerMove = (event: PointerEvent) => {
    if (reducedMotion || state.draggingSplit || event.pointerType !== 'mouse') return;
    state.targetCursorX = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    state.targetCursorY = -(event.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
  };

  const onWindowPointerLeave = () => {
    state.targetCursorX = 0;
    state.targetCursorY = 0;
  };

  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  document.addEventListener('pointerleave', onWindowPointerLeave);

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
    const presetIndex = Number(event.key) - 1;
    if (/^[1-5]$/.test(event.key) && NEBULA_PRESETS[presetIndex]) {
      selectPreset(NEBULA_PRESETS[presetIndex]!);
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
      state.targetCursorX = 0;
      state.targetCursorY = 0;
      state.cursorX = 0;
      state.cursorY = 0;
      state.tint.copy(state.targetTint);
      state.pan = state.targetPan;
      setPaused(true);
      syncUniforms();
      drawStars(state.clock);
      renderFrame();
    }
  };
  reducedMotionQuery.addEventListener('change', onMotionChange);

  const onContextLost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(rafId);
    errorBox.hidden = false;
    errorText.textContent = 'WebGL context was lost. Reload or switch tabs back to restore rendering.';
  };
  nebulaCanvas.addEventListener('webglcontextlost', onContextLost);

  // Rolling FPS / frame time telemetry
  function tick(now: number): void {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    const rawDt = now - lastNow;
    lastNow = now;
    const dt = Math.min(rawDt * 0.001, 0.1);

    if (!state.paused && !reducedMotion) {
      state.clock += dt;
    }

    // Exponentially damp pointer parallax & palette transitions
    let dirty = !state.paused && !reducedMotion;
    const cursorBlend = reducedMotion ? 1 : 1 - Math.exp(-dt * 4.5);
    const nextCursorX = state.cursorX + (state.targetCursorX - state.cursorX) * cursorBlend;
    const nextCursorY = state.cursorY + (state.targetCursorY - state.cursorY) * cursorBlend;
    if (Math.abs(nextCursorX - state.cursorX) > 0.0002 || Math.abs(nextCursorY - state.cursorY) > 0.0002) {
      state.cursorX = nextCursorX;
      state.cursorY = nextCursorY;
      dirty = true;
    }

    const paletteBlend = reducedMotion ? 1 : 1 - Math.exp(-dt * 4.2);
    const tx = state.targetTint.x - state.tint.x;
    const ty = state.targetTint.y - state.tint.y;
    const tz = state.targetTint.z - state.tint.z;
    const tw = state.targetTint.w - state.tint.w;
    if (tx * tx + ty * ty + tz * tz + tw * tw > 0.00001) {
      state.tint.lerp(state.targetTint, paletteBlend);
      dirty = true;
    } else if (!state.tint.equals(state.targetTint)) {
      state.tint.copy(state.targetTint);
      dirty = true;
    }

    if (Math.abs(state.targetPan - state.pan) > 0.0002) {
      state.pan += (state.targetPan - state.pan) * paletteBlend;
      dirty = true;
    } else if (state.pan !== state.targetPan) {
      state.pan = state.targetPan;
      dirty = true;
    }

    if (dirty) {
      syncUniforms();
      if (state.starsVisible) drawStars(state.clock);
      renderFrame();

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
    } else if (state.paused || reducedMotion) {
      sampleStart = now;
      sampleFrames = 0;
      sampleDtSum = 0;
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);

    nebulaCanvas.removeEventListener('webglcontextlost', onContextLost);
    window.removeEventListener('pointermove', onWindowPointerMove);
    document.removeEventListener('pointerleave', onWindowPointerLeave);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    reducedMotionQuery.removeEventListener('change', onMotionChange);

    proceduralSky.geometry.dispose();
    proceduralSky.material.dispose();
    if (textureSky) {
      textureSky.geometry.dispose();
      textureSky.material.dispose();
    }
    nebulaTexture?.dispose();
    renderer.dispose();
  }

  window.addEventListener('pagehide', dispose, { once: true });

  // Initial sync & render
  setPaused(reducedMotion);
  selectPreset(NEBULA_PRESETS[0]!, true);
  setMode('pure');
  resize();
  renderFrame();
  rafId = requestAnimationFrame(tick);
}

boot();
