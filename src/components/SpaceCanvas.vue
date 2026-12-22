<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { CometField, type CometKind } from '@/scene/CometField';
import type { RingScan } from '@/scene/SaturnScene';
import {
  SolarEngine,
  type MarsSurfacePhase,
  type MoonBeaconPoint,
  type ScreenPoint,
  type TimelinePoint,
} from '@/scene/SolarEngine';
import type { MarsTargetPoint, MarsTerminalQuad } from '@/scene/MarsOutpostScene';
import type { WorldKey } from '@/config/worlds';
import { MARS_SURFACE_PATH, type MarsTargetId } from '@/data/marsProjects';
import { LUNAR_LABS, lunarLabHashPath, type LunarLabId } from '@/data/lunarLabs';
import { useFlight } from '@/composables/useFlight';
import { useSolarClock } from '@/composables/useSolarClock';
import { useLunarPhase } from '@/composables/useLunarPhase';
import { useOrbitalView } from '@/composables/useOrbitalView';
import { useUranusTimeline } from '@/composables/useUranusTimeline';
import { useHud } from '@/composables/useHud';
import { profile } from '@/data/profile';

import type { PlotFrame } from '@/data/telemetryPlot';
const props = defineProps<{
  nebulaSpeed: number;
  plot: PlotFrame | null;
  surveySite: LunarLabId | null;
  terminatorParams: { sunAngle: number; scatter: number };
  marsSurface: boolean;
  marsHoveredStation: MarsTargetId | null;
  marsTerminalFocus: number;
}>();
const emit = defineEmits<{
  surveyZoom: [progress: number];
  marsTargets: [points: MarsTargetPoint[]];
  marsTerminalQuad: [quad: MarsTerminalQuad];
  marsPhase: [phase: MarsSurfacePhase];
}>();
const router = useRouter();

const starsCanvasRef = ref<HTMLCanvasElement | null>(null);
const cometCanvasRef = ref<HTMLCanvasElement | null>(null);
const dustCanvasRef = ref<HTMLCanvasElement | null>(null);
const starfieldRef = ref<HTMLDivElement | null>(null);
const accentSkyRef = ref<HTMLDivElement | null>(null);
const planetCanvasRef = ref<HTMLCanvasElement | null>(null);
const marsDustRef = ref<HTMLDivElement | null>(null);
const marsPhase = ref<MarsSurfacePhase>('orbit');
const marsSkyVisible = ref(false);
let ringTap: { id: number; x: number; y: number; kind: 'ring' | 'moon' } | null = null;
let marsTap: { id: number; x: number; y: number } | null = null;
let earthriseTap: { id: number; x: number; y: number } | null = null;
let departureAfterAscent: WorldKey | null = null;

const {
  currentWorld,
  isFlying,
  isDetailView,
  flightMode,
  isStarMapOpen,
  sceneReady,
  setFlying,
  setTransitAu,
  triggerArrival,
  setSceneReady,
  setSceneError,
  setEarthDragState,
} = useFlight();
const { registerBridge, syncFromEngine, notifyInteraction } = useSolarClock();
const { registerLunarBridge } = useLunarPhase();
const { toggleDetail } = useOrbitalView();
const { selectedMilestone, selectMilestone } = useUranusTimeline();
const { hudMode, publishHudFrame, setHudPointer } = useHud();
const isHudClean = computed(() => hudMode.value === 'clean');
const satellitePoints = ref<ScreenPoint[]>([]);
const timelinePoints = ref<TimelinePoint[]>([]);
const moonBeaconPoints = ref<MoonBeaconPoint[]>([]);
const ringElevation = ref(18);
const ringScan = ref<RingScan | null>(null);
const scanPosition = computed(() => {
  const hit = ringScan.value;
  if (!hit) return;
  const dx = hit.x > window.innerWidth - 255 ? -1 : 1;
  const dy = hit.y < 195 ? 1 : -1;
  return {
    '--rx': `${hit.x.toFixed(1)}px`,
    '--ry': `${hit.y.toFixed(1)}px`,
    '--dx': dx,
    '--dy': dy,
  };
});
const uranusHovered = ref(false);
const moonHovered = ref(false);
const earthriseHovered = ref(false);
const showUranusOverlay = computed(() => currentWorld.value === 'uranus' &&
  sceneReady.value && !isFlying.value && !isStarMapOpen.value);
const showMoonOverlay = computed(() => currentWorld.value === 'moon' &&
  sceneReady.value && !isFlying.value && !isStarMapOpen.value);
let uranusPointerId: number | null = null;
let moonPointerId: number | null = null;

const moonBeaconItems = computed(() =>
  moonBeaconPoints.value.map((pt, index) => ({
    ...pt,
    lab: LUNAR_LABS[index]!,
  })),
);

const accentStars = [
  { x: 14, y: 19, size: 2, period: 7.4, delay: -5.7, drift: 0 },
  { x: 29, y: 30, size: 1.5, period: 9.3, delay: -2.8, drift: 0.72 },
  { x: 38, y: 11, size: 1.3, period: 0, delay: 0, drift: 0.47 },
  { x: 45, y: 63, size: 2, period: 8.2, delay: -4.3, drift: 0 },
  { x: 18, y: 72, size: 1.5, period: 0, delay: 0, drift: 0.86 },
  { x: 51, y: 35, size: 1.6, period: 11.2, delay: -8.7, drift: 0.45 },
  { x: 57, y: 19, size: 1.5, period: 0, delay: 0, drift: 0.61 },
  { x: 68, y: 12, size: 1.8, period: 8.8, delay: -1.7, drift: 0 },
  { x: 35, y: 77, size: 1.7, period: 9.7, delay: -5.2, drift: 0.96 },
];

// Pin the clusters to the open sky between the title and the Milky Way.
const clusteredStars = [
  [0.15, 0.082, 0.98], [0.21, 0.245, 0.93],

  [0.431, 0.268, 0.82], [0.445, 0.292, 0.68], [0.464, 0.257, 0.79],
  [0.474, 0.315, 0.67], [0.483, 0.281, 0.85], [0.498, 0.297, 0.75],

  [0.533, 0.329, 0.64], [0.552, 0.352, 0.86], [0.561, 0.312, 0.81],
  [0.557, 0.369, 0.69], [0.588, 0.396, 0.83], [0.608, 0.415, 0.69],

  [0.429, 0.543, 0.74], [0.448, 0.565, 0.71], [0.457, 0.539, 0.86],
  [0.484, 0.578, 0.81], [0.494, 0.601, 0.64], [0.506, 0.581, 0.69], [0.534, 0.629, 0.79],

  [0.368, 0.721, 0.75], [0.381, 0.711, 0.66], [0.395, 0.733, 0.89],
  [0.416, 0.695, 0.76], [0.449, 0.731, 0.69], [0.468, 0.759, 0.82], [0.482, 0.746, 0.72],
].map(([x, y, brightness]) => ({ x, y, brightness }));

const pointerMotion = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

interface StarLayer {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  count: number;
  radius: number;
  radiusRange: number;
  opacity: number;
  opacityRange: number;
  points: { x: number; y: number; brightness: number }[];
}

let starLayers: StarLayer[] = [];
let engine: SolarEngine | null = null;
let cometField: CometField | null = null;
let previousTint = -1;
let previousUranusTint = -1;
let previousMoonTint = -1;
let previousRailPosition = '';
let isDraggingEarth = false;
let previousPointer: { x: number; y: number; time: number } | undefined;
let tailTimer: number | undefined;

// 星际飞行分层失重惯性 + 鼠标深空四层微视差（纯单向阻尼跟随，静止后自动停止计算）
const inertia = {
  initialized: false,
  targetBlend: 0,
  targetVel: 0,
  galaxyBlend: 0,
  starsBlend: 0,
  dustBlend: 0,
  bank: 0,
  surge: 0,
  targetCursorX: 0,
  targetCursorY: 0,
  galaxyCursorX: 0,
  galaxyCursorY: 0,
  starsCursorX: 0,
  starsCursorY: 0,
  dustCursorX: 0,
  dustCursorY: 0,
};
let inertiaRafId: number | null = null;
let inertiaPrevTime: number | undefined;

function applyInertiaCssVars() {
  engine?.skyCursor.set(inertia.galaxyCursorX, -inertia.galaxyCursorY);
  const style = starfieldRef.value?.style;
  if (!style) return;
  const gPan = 0.5 - inertia.galaxyBlend;
  const sPan = 0.5 - inertia.starsBlend;
  const dPan = 0.5 - inertia.dustBlend;
  const gLift = -Math.sin(Math.PI * inertia.galaxyBlend);
  const sLift = -Math.sin(Math.PI * inertia.starsBlend);
  const dLift = -Math.sin(Math.PI * inertia.dustBlend);

  style.setProperty('--galaxy-pan', gPan.toFixed(5));
  style.setProperty('--galaxy-lift', gLift.toFixed(5));
  style.setProperty('--galaxy-progress', inertia.galaxyBlend.toFixed(5));
  style.setProperty('--stars-pan', sPan.toFixed(5));
  style.setProperty('--stars-lift', sLift.toFixed(5));
  style.setProperty('--dust-pan', dPan.toFixed(5));
  style.setProperty('--dust-lift', dLift.toFixed(5));
  style.setProperty('--flight-bank', `${inertia.bank.toFixed(4)}deg`);
  style.setProperty('--flight-surge', inertia.surge.toFixed(5));
  style.setProperty('--galaxy-cursor-x', `${(inertia.galaxyCursorX * 7).toFixed(2)}px`);
  style.setProperty('--galaxy-cursor-y', `${(inertia.galaxyCursorY * 5).toFixed(2)}px`);
  style.setProperty('--stars-cursor-x', `${(inertia.starsCursorX * 11).toFixed(2)}px`);
  style.setProperty('--stars-cursor-y', `${(inertia.starsCursorY * 8).toFixed(2)}px`);
  style.setProperty('--dust-cursor-x', `${(inertia.dustCursorX * 25).toFixed(2)}px`);
  style.setProperty('--dust-cursor-y', `${(inertia.dustCursorY * 18).toFixed(2)}px`);
}

function stopInertiaLoop() {
  if (inertiaRafId !== null) {
    window.cancelAnimationFrame(inertiaRafId);
    inertiaRafId = null;
  }
  inertiaPrevTime = undefined;
}

function snapInertiaToTarget() {
  stopInertiaLoop();
  inertia.galaxyBlend = inertia.targetBlend;
  inertia.starsBlend = inertia.targetBlend;
  inertia.dustBlend = inertia.targetBlend;
  inertia.bank = 0;
  inertia.surge = 0;
  if (reducedMotionQuery.matches) {
    inertia.targetCursorX = 0;
    inertia.targetCursorY = 0;
  }
  inertia.galaxyCursorX = inertia.targetCursorX;
  inertia.galaxyCursorY = inertia.targetCursorY;
  inertia.starsCursorX = inertia.targetCursorX;
  inertia.starsCursorY = inertia.targetCursorY;
  inertia.dustCursorX = inertia.targetCursorX;
  inertia.dustCursorY = inertia.targetCursorY;
  applyInertiaCssVars();
}

function isInertiaSettled(): boolean {
  return (
    Math.abs(inertia.targetVel) < 0.0005 &&
    Math.abs(inertia.targetBlend - inertia.galaxyBlend) < 0.00025 &&
    Math.abs(inertia.targetBlend - inertia.starsBlend) < 0.00025 &&
    Math.abs(inertia.targetBlend - inertia.dustBlend) < 0.00025 &&
    Math.abs(inertia.bank) < 0.002 &&
    Math.abs(inertia.surge) < 0.0004 &&
    Math.abs(inertia.targetCursorX - inertia.galaxyCursorX) < 0.001 &&
    Math.abs(inertia.targetCursorY - inertia.galaxyCursorY) < 0.001 &&
    Math.abs(inertia.targetCursorX - inertia.starsCursorX) < 0.001 &&
    Math.abs(inertia.targetCursorY - inertia.starsCursorY) < 0.001 &&
    Math.abs(inertia.targetCursorX - inertia.dustCursorX) < 0.001 &&
    Math.abs(inertia.targetCursorY - inertia.dustCursorY) < 0.001
  );
}

function ensureInertiaLoop() {
  if (reducedMotionQuery.matches) {
    snapInertiaToTarget();
    return;
  }
  if (!isInertiaSettled() && inertiaRafId === null) {
    inertiaPrevTime = undefined;
    inertiaRafId = window.requestAnimationFrame(stepInertia);
  }
}

function stepInertia(now: number) {
  inertiaRafId = null;
  if (reducedMotionQuery.matches) {
    snapInertiaToTarget();
    return;
  }

  const dt = inertiaPrevTime === undefined ? 0.016 : Math.min((now - inertiaPrevTime) / 1000, 0.05);
  inertiaPrevTime = now;

  // 归一化飞行速度（常规巡航峰值约 ±1，折跃限幅 ±1.35，避免过度晃动）
  const vNorm = Math.max(-1.35, Math.min(1.35, inertia.targetVel / 0.7));
  const targetBank = vNorm * 0.62;
  const targetSurge = Math.min(1, Math.abs(vNorm));

  const damp = (tau: number) => 1 - Math.exp(-dt / tau);
  inertia.galaxyBlend += (inertia.targetBlend - inertia.galaxyBlend) * damp(0.09);
  inertia.starsBlend += (inertia.targetBlend - inertia.starsBlend) * damp(0.17);
  inertia.dustBlend += (inertia.targetBlend - inertia.dustBlend) * damp(0.30);
  inertia.bank += (targetBank - inertia.bank) * damp(0.22);
  inertia.surge += (targetSurge - inertia.surge) * damp(0.24);

  const gcDamp = damp(0.22);
  const scDamp = damp(0.18);
  const dcDamp = damp(0.14);
  inertia.galaxyCursorX += (inertia.targetCursorX - inertia.galaxyCursorX) * gcDamp;
  inertia.galaxyCursorY += (inertia.targetCursorY - inertia.galaxyCursorY) * gcDamp;
  inertia.starsCursorX += (inertia.targetCursorX - inertia.starsCursorX) * scDamp;
  inertia.starsCursorY += (inertia.targetCursorY - inertia.starsCursorY) * scDamp;
  inertia.dustCursorX += (inertia.targetCursorX - inertia.dustCursorX) * dcDamp;
  inertia.dustCursorY += (inertia.targetCursorY - inertia.dustCursorY) * dcDamp;

  if (isInertiaSettled()) {
    snapInertiaToTarget();
    return;
  }

  applyInertiaCssVars();
  inertiaRafId = window.requestAnimationFrame(stepInertia);
}

function updateBackgroundInertia(marsBlend: number, marsVelocity: number) {
  inertia.targetBlend = marsBlend;
  inertia.targetVel = marsVelocity;
  if (!inertia.initialized || reducedMotionQuery.matches) {
    inertia.initialized = true;
    snapInertiaToTarget();
    return;
  }
  ensureInertiaLoop();
}

function syncCometPause() {
  cometField?.setPaused(
    !sceneReady.value || isFlying.value || isStarMapOpen.value || marsPhase.value !== 'orbit' || document.hidden,
  );
}

function handleReducedMotionChange() {
  if (reducedMotionQuery.matches) {
    snapInertiaToTarget();
    engine?.setMarsSurfacePointer(0, 0);
  }
  cometField?.setReducedMotion(reducedMotionQuery.matches);
}

function handleVisibilityChange() {
  syncCometPause();
}

function paintStars(layer: StarLayer) {
  const { context } = layer;
  const w = window.innerWidth;
  const h = window.innerHeight;
  context.clearRect(0, 0, w + 1, h + 1);
  for (const { x, y, brightness } of layer.points) {
    const px = x * w;
    const py = y * h;
    const opacity = layer.opacity + brightness ** 3 * layer.opacityRange;
    const radius = layer.radius + brightness ** 4 * layer.radiusRange;
    const spectrum = x * 73 + y * 37;
    const color = spectrum % 1 < 0.18 ? '255, 209, 166' : spectrum % 1 < 0.52 ? '162, 199, 255' : '225, 237, 255';
    context.fillStyle = `rgba(${color}, ${opacity})`;
    context.beginPath();
    context.arc(px, py, radius, 0, 2 * Math.PI);
    context.fill();
  }
}

function drawStarLayers() {
  const ratio = Math.min(window.devicePixelRatio, 2);
  for (const layer of starLayers) {
    layer.canvas.width = Math.round(window.innerWidth * ratio);
    layer.canvas.height = Math.round(window.innerHeight * ratio);
    layer.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    paintStars(layer);
  }
}

function handleResize() {
  drawStarLayers();
  cometField?.resize(window.innerWidth, window.innerHeight);
  engine?.resize(window.innerWidth, window.innerHeight);
}

const UI_SELECTOR = 'button, a, input, header, footer, .identity, .rail-wrap, .solar-ctrl, .lunar-ctrl, .dossier, .lab-chamber, .survey-ui, .telemetry-screen, dialog';

function pauseSatellites(paused: boolean) {
  engine?.setSatellitesPaused(paused || isStarMapOpen.value);
}

function handlePointerDown(event: PointerEvent) {
  if (event.button !== 0 || !engine || marsPhase.value !== 'orbit') return;
  const target = event.target as HTMLElement | null;
  if (target?.closest(UI_SELECTOR)) return;
  if (uranusPointerId !== null || moonPointerId !== null) return;
  if (currentWorld.value === 'saturn' && !isHudClean.value && !isDetailView.value && !isStarMapOpen.value) {
    const saturnTarget = engine.pickSaturnTarget(event.clientX, event.clientY);
    if (saturnTarget) {
      ringTap = { id: event.pointerId, x: event.clientX, y: event.clientY, kind: saturnTarget };
      return;
    }
  }
  if (engine.isPointerOverMars(event.clientX, event.clientY)) {
    marsTap = { id: event.pointerId, x: event.clientX, y: event.clientY };
    return;
  }
  if (engine.handleMoonPointerDown(event.clientX, event.clientY, event.timeStamp)) {
    moonPointerId = event.pointerId;
    try {
      target?.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic or non-capturable pointer targets.
    }
    document.documentElement.dataset.moonPointer = 'active';
    return;
  }
  if (engine.isPointerOverEarthrise(event.clientX, event.clientY)) {
    earthriseTap = { id: event.pointerId, x: event.clientX, y: event.clientY };
    return;
  }
  if (engine.handleUranusPointerDown(event.clientX, event.clientY)) {
    uranusPointerId = event.pointerId;
    document.documentElement.dataset.uranusPointer = 'active';
    return;
  }
  if (engine.handlePointerDown(event.clientX, event.clientY)) {
    isDraggingEarth = true;
    previousPointer = undefined;
    window.clearTimeout(tailTimer);
    accentSkyRef.value?.style.removeProperty('--tail-opacity');
    setEarthDragState('active');
    notifyInteraction(true);
  }
}

function updatePointerStars(event: PointerEvent) {
  const style = accentSkyRef.value?.style;
  if (!style) return;

  const nx = 0.5 - event.clientX / window.innerWidth;
  const ny = 0.5 - event.clientY / window.innerHeight;
  setHudPointer(nx, ny);
  if (isDetailView.value) engine?.setUranusDetailPointer(-2 * nx, -2 * ny);
  inertia.targetCursorX = nx;
  inertia.targetCursorY = ny;
  ensureInertiaLoop();

  // 呼吸亮星叠加在 .accent-sky 之上，额外走一小段更近景的视差与微尾迹
  const x = nx * 12;
  const y = ny * 9;
  style.setProperty('--cursor-x', `${x}px`);
  style.setProperty('--cursor-y', `${y}px`);

  if (previousPointer) {
    const dx = previousPointer.x - x;
    const dy = previousPointer.y - y;
    const distance = Math.hypot(dx, dy);
    if (distance > 0.03) {
      const elapsed = Math.max(event.timeStamp - previousPointer.time, 12);
      const intensity = Math.min(1, 34 * distance / elapsed);
      style.setProperty('--tail-angle', `${Math.atan2(dy, dx)}rad`);
      style.setProperty('--tail-length', `${8 + intensity * 20}px`);
      style.setProperty('--tail-opacity', String(0.3 + intensity * 0.52));
      window.clearTimeout(tailTimer);
      tailTimer = window.setTimeout(() => style.removeProperty('--tail-opacity'), 115);
    }
  }
  previousPointer = { x, y, time: event.timeStamp };
}

function handlePointerMove(event: PointerEvent) {
  if (ringTap?.id === event.pointerId && Math.hypot(event.clientX-ringTap.x, event.clientY-ringTap.y) >= 5) ringTap = null;
  if (marsPhase.value === 'surface') {
    if (
      event.pointerType === 'mouse' &&
      pointerMotion.matches &&
      !isStarMapOpen.value
    ) {
      const nx = 0.5 - event.clientX / window.innerWidth;
      const ny = 0.5 - event.clientY / window.innerHeight;
      engine?.setMarsSurfacePointer(nx, ny);
    }
    return;
  }
  if (marsPhase.value !== 'orbit') return;
  if (uranusPointerId !== null && event.pointerId !== uranusPointerId) return;
  if (moonPointerId !== null && event.pointerId !== moonPointerId) return;
  if (
    event.pointerType === 'mouse' &&
    pointerMotion.matches &&
    !isStarMapOpen.value &&
    !isFlying.value &&
    !isDraggingEarth && uranusPointerId === null && moonPointerId === null
  ) {
    updatePointerStars(event);
  }
  if (!engine) return;
  const target = event.target as HTMLElement | null;
  const isOverUi = Boolean(target?.closest(UI_SELECTOR)) ||
    (currentWorld.value === 'saturn' && (isHudClean.value || event.pointerType === 'touch' || window.innerWidth <= 760));
  engine.handlePointerMove(event.clientX, event.clientY, isOverUi, event.timeStamp);
  if (isDraggingEarth) notifyInteraction(true);
}

function resetPointerDrift() {
  if (moonPointerId !== null) {
    moonPointerId = null;
    engine?.handlePointerUp();
    delete document.documentElement.dataset.moonPointer;
  }
  ringTap = null;
  marsTap = null;
  earthriseTap = null;
  setHudPointer(0, 0);
  engine?.clearHover();
  engine?.setUranusDetailPointer();
  engine?.setMarsSurfacePointer(0, 0);
  previousPointer = undefined;
  window.clearTimeout(tailTimer);
  accentSkyRef.value?.style.removeProperty('--cursor-x');
  accentSkyRef.value?.style.removeProperty('--cursor-y');
  accentSkyRef.value?.style.removeProperty('--tail-opacity');
  inertia.targetCursorX = 0;
  inertia.targetCursorY = 0;
  ensureInertiaLoop();
}

function handlePointerUp(event: PointerEvent) {
  if (ringTap?.id === event.pointerId) {
    const tap = ringTap;
    ringTap = null;
    if (!(event.target as HTMLElement)?.closest(UI_SELECTOR) && !isHudClean.value && !isDetailView.value &&
        !isStarMapOpen.value && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 5 &&
        engine?.pickSaturnTarget(event.clientX, event.clientY) === tap.kind) {
      if (tap.kind === 'moon') {
        void router.push({ path: '/saturn/telemetry', query: { view: 'models' } });
      } else {
        toggleDetail();
      }
    }
    return;
  }
  if (marsTap?.id === event.pointerId) {
    const tap = marsTap;
    marsTap = null;
    const target = event.target as HTMLElement | null;
    if (!target?.closest(UI_SELECTOR) && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 7 &&
        engine?.isPointerOverMars(event.clientX, event.clientY)) {
      void router.push(MARS_SURFACE_PATH);
    }
    return;
  }
  if (earthriseTap?.id === event.pointerId) {
    const tap = earthriseTap;
    earthriseTap = null;
    const target = event.target as HTMLElement | null;
    if (!target?.closest(UI_SELECTOR) && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 7 &&
        engine?.isPointerOverEarthrise(event.clientX, event.clientY)) {
      void router.push('/');
    }
    return;
  }
  if (moonPointerId === event.pointerId) {
    moonPointerId = null;
    engine?.handlePointerUp(event.clientX, event.clientY, event.timeStamp);
    if (moonHovered.value) document.documentElement.dataset.moonPointer = 'ready';
    else delete document.documentElement.dataset.moonPointer;
    return;
  }
  if (uranusPointerId === event.pointerId) {
    uranusPointerId = null;
    engine?.handlePointerUp(event.clientX, event.clientY);
    delete document.documentElement.dataset.uranusPointer;
    return;
  }
  if (!engine || !isDraggingEarth) return;
  isDraggingEarth = false;
  previousPointer = undefined;
  notifyInteraction(false);
  engine.handlePointerUp(event.clientX, event.clientY);
}

function handlePointerCancel(event: PointerEvent) {
  if (ringTap?.id === event.pointerId) ringTap = null;
  if (marsTap?.id === event.pointerId) marsTap = null;
  if (earthriseTap?.id === event.pointerId) earthriseTap = null;
  if (moonPointerId === event.pointerId) {
    moonPointerId = null;
    engine?.handlePointerUp();
    delete document.documentElement.dataset.moonPointer;
    return;
  }
  if (uranusPointerId === event.pointerId) {
    uranusPointerId = null;
    engine?.handlePointerUp();
    delete document.documentElement.dataset.uranusPointer;
    return;
  }
  if (!engine || !isDraggingEarth) return;
  isDraggingEarth = false;
  previousPointer = undefined;
  notifyInteraction(false);
  engine.handlePointerUp();
  setEarthDragState('');
}

onMounted(() => {
  if (starsCanvasRef.value && dustCanvasRef.value) {
    const configs = [
      { canvas: starsCanvasRef.value, count: 610, radius: 0.3, radiusRange: 0.76, opacity: 0.12, opacityRange: 0.7 },
      { canvas: dustCanvasRef.value, count: 62, radius: 0.49, radiusRange: 1.06, opacity: 0.15, opacityRange: 0.46 },
    ];
    starLayers = configs.map((cfg) => {
      const points = Array.from({ length: cfg.count }, () => ({
        x: Math.random(),
        y: Math.random(),
        brightness: Math.random(),
      }));
      if (cfg.canvas === starsCanvasRef.value) points.push(...clusteredStars);
      return { ...cfg, context: cfg.canvas.getContext('2d')!, points };
    });
    drawStarLayers();
  }

  if (cometCanvasRef.value) {
    cometField = new CometField(
      cometCanvasRef.value,
      currentWorld.value,
      reducedMotionQuery.matches,
      true,
    );
    if (import.meta.env.DEV) {
      (window as Window & { __spawnComet?: (kind?: CometKind) => void }).__spawnComet = (kind) =>
        cometField?.spawn(kind);
    }
  }

  if (!planetCanvasRef.value) return;
  engine = new SolarEngine({
    onReady: () => {
      setSceneReady(true);
      setSceneError(null);
      syncCometPause();
    },
    onError: (error) => {
      console.error(error);
      setSceneError('星球加载失败，请检查浏览器 WebGL 支持与贴图资源。');
    },
    onTelemetry: (t) => {
      if (!t.flying && t.saturnBlend === 1) ringElevation.value = Math.round(t.ringElevation);
      if (t.marsBlend !== previousTint && (!t.flying || Math.abs(t.marsBlend - previousTint) > 0.0005)) {
        document.documentElement.style.setProperty('--mars-tint', `${(t.marsBlend * 100).toFixed(2)}%`);
        document.documentElement.style.setProperty('--flight-progress', t.marsBlend.toFixed(4));
        previousTint = t.marsBlend;
      }
      if (t.uranusBlend !== previousUranusTint && (!t.flying || Math.abs(t.uranusBlend - previousUranusTint) > 0.0005)) {
        document.documentElement.style.setProperty('--uranus-tint', `${(t.uranusBlend * 100).toFixed(2)}%`);
        document.documentElement.style.setProperty('--uranus-progress', t.uranusBlend.toFixed(4));
        previousUranusTint = t.uranusBlend;
      }
      if (t.moonBlend !== previousMoonTint && (!t.flying || Math.abs(t.moonBlend - previousMoonTint) > 0.0005)) {
        document.documentElement.style.setProperty('--moon-progress', t.moonBlend.toFixed(4));
        previousMoonTint = t.moonBlend;
      }
      updateBackgroundInertia(t.spacePan, t.flightVelocity);
      const railPosition = t.railPosition.toFixed(4);
      if (railPosition !== previousRailPosition) {
        document.documentElement.style.setProperty('--rail-position', railPosition);
        previousRailPosition = railPosition;
      }
      if (t.flying) {
        document.documentElement.style.setProperty('--plate-fly-opacity', t.plateOpacity.toFixed(3));
        setTransitAu(t.au);
      } else {
        document.documentElement.style.removeProperty('--plate-fly-opacity');
      }
      syncFromEngine(
        t.solarHour,
        t.solarMode,
        t.facingLongitude,
        t.subsolarLongitude,
        t.facingPhase,
      );
      publishHudFrame({
        flying: t.flying,
        warpFactor: t.warpFactor,
        speedNorm: t.speedNorm,
        rollDeg: t.rollDeg,
        au: t.au,
        deltaAu: t.deltaAu,
        etaSec: t.etaSec,
        headingDeg: t.headingDeg,
        bearings: t.bearings,
        lockedPlanet: t.lockedPlanet,
      });
    },
    onArrived: (world) => {
      triggerArrival(world);
    },
    onEarthHoverChange: (hovering) => {
      if (!isDraggingEarth) {
        setEarthDragState(hovering ? 'ready' : '');
      }
    },
    onMarsHoverChange: (hovering) => {
      document.documentElement.toggleAttribute('data-mars-pointer', hovering);
    },
    onUranusHoverChange: (hovering) => {
      uranusHovered.value = hovering;
      if (uranusPointerId !== null) return;
      if (hovering) document.documentElement.dataset.uranusPointer = 'ready';
      else delete document.documentElement.dataset.uranusPointer;
    },
    onMoonHoverChange: (hovering) => {
      moonHovered.value = hovering;
      if (moonPointerId !== null) return;
      if (hovering) document.documentElement.dataset.moonPointer = 'ready';
      else delete document.documentElement.dataset.moonPointer;
    },
    onEarthriseHoverChange: (hovering) => {
      earthriseHovered.value = hovering;
      document.documentElement.toggleAttribute('data-earthrise-pointer', hovering);
    },
    onPlanetClick: toggleDetail,
    onUranusSatellites: (points) => {
      if (window.innerWidth > 760 && showUranusOverlay.value) satellitePoints.value = points;
    },
    onUranusTimeline: (points) => { timelinePoints.value = points; },
    onRingScan: hit => {
      ringScan.value = hit;
      document.documentElement.toggleAttribute('data-ring-pointer', !!hit);
    },
    onSurveyZoom: progress => emit('surveyZoom', progress),
    onMoonBeacons: (points) => {
      if (window.innerWidth > 760 && showMoonOverlay.value && !isDetailView.value) {
        moonBeaconPoints.value = points;
      } else if (moonBeaconPoints.value.length) {
        moonBeaconPoints.value = [];
      }
    },
    onMarsTargets: (points) => emit('marsTargets', points),
    onMarsTerminalQuad: (quad) => emit('marsTerminalQuad', quad),
    onMarsPhase: (phase, surface, dust) => {
      marsSkyVisible.value = surface;
      if (marsDustRef.value) marsDustRef.value.style.opacity = dust.toFixed(3);
      if (marsPhase.value !== phase) {
        marsPhase.value = phase;
        if (phase !== 'surface') engine?.setMarsSurfacePointer(0, 0);
        emit('marsPhase', phase);
        syncCometPause();
      }
      if (phase === 'orbit' && departureAfterAscent) {
        const next = departureAfterAscent;
        departureAfterAscent = null;
        queueMicrotask(() => {
          if (currentWorld.value === next) startPlanetFlight(next);
        });
      }
    },
  });

  registerBridge({
    setManualHour: (hour) => engine?.setSolarHourManual(hour),
    setMode: (mode) => engine?.setSolarMode(mode),
  });
  registerLunarBridge({
    setPhase: (phase) => engine?.setLunarPhase(phase),
  });

  engine.nebulaSpeed = props.nebulaSpeed;
  engine.setTelemetryPlot(props.plot);
  engine.setUranusMilestone(selectedMilestone.value);
  engine.setTerminatorParams(props.terminatorParams.sunAngle, props.terminatorParams.scatter);
  engine.setSurvey(props.surveySite);
  engine.setDetailMode(isDetailView.value && !props.surveySite, true);
  engine.setMarsHoveredStation(props.marsHoveredStation);
  engine.setMarsTerminalFocus(props.marsTerminalFocus);
  void engine.mount(planetCanvasRef.value, currentWorld.value);
  window.addEventListener('resize', handleResize);
  window.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerCancel);
  window.addEventListener('blur', resetPointerDrift);
  document.documentElement.addEventListener('pointerleave', resetPointerDrift);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  pointerMotion.addEventListener('change', resetPointerDrift);
  reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
});

function startPlanetFlight(world: WorldKey) {
  if (engine) setFlying(engine.flyTo(world, { mode: flightMode.value }));
}

watch(currentWorld, (next) => {
  uranusPointerId = null;
  uranusHovered.value = false;
  delete document.documentElement.dataset.uranusPointer;
  moonPointerId = null;
  moonHovered.value = false;
  earthriseHovered.value = false;
  delete document.documentElement.dataset.moonPointer;
  delete document.documentElement.dataset.earthrisePointer;
  pauseSatellites(false);
  cometField?.setWorld(next);
  if (engine && marsPhase.value !== 'orbit') {
    departureAfterAscent = next;
    setFlying(true);
    engine.setMarsSurface(false);
  } else {
    startPlanetFlight(next);
  }
});

watch([isDetailView, () => props.surveySite], ([detail, site]) => {
  engine?.setSurvey(site);
  engine?.setDetailMode(detail && !site);
  pauseSatellites(false);
});

watch(
  () => [props.terminatorParams.sunAngle, props.terminatorParams.scatter] as const,
  ([sunAngle, scatter]) => {
    engine?.setTerminatorParams(sunAngle, scatter);
  },
);

watch(() => props.marsSurface, (surface) => {
  engine?.setMarsSurface(surface);
  syncCometPause();
});

watch(() => props.marsHoveredStation, (id) => engine?.setMarsHoveredStation(id));
watch(() => props.marsTerminalFocus, (progress) => engine?.setMarsTerminalFocus(progress));

watch(() => props.nebulaSpeed, speed => { if (engine) engine.nebulaSpeed = speed; });
watch(() => props.plot, plot => engine?.setTelemetryPlot(plot));
watch(selectedMilestone, (index) => engine?.setUranusMilestone(index));

watch([showUranusOverlay, isDetailView], ([visible, detail]) => {
  if (!visible || detail) satellitePoints.value = [];
}, { flush: 'sync' });

watch([showMoonOverlay, isDetailView], ([visible, detail]) => {
  if (!visible || detail) moonBeaconPoints.value = [];
}, { flush: 'sync' });

watch(isHudClean, (clean) => {
  if (clean && currentWorld.value === 'saturn') engine?.clearHover();
  if (clean) pauseSatellites(false);
});

watch(isStarMapOpen, (open) => {
  engine?.setInteractiveBlocked(open);
  if (open) {
    uranusPointerId = null;
    delete document.documentElement.dataset.uranusPointer;
    moonPointerId = null;
    delete document.documentElement.dataset.moonPointer;
    delete document.documentElement.dataset.earthrisePointer;
  }
  pauseSatellites(false);
  if (open) resetPointerDrift();
  syncCometPause();
});

watch(isFlying, (flying) => {
  if (flying) resetPointerDrift();
  syncCometPause();
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('pointerdown', handlePointerDown);
  window.removeEventListener('pointermove', handlePointerMove);
  window.removeEventListener('pointerup', handlePointerUp);
  window.removeEventListener('pointercancel', handlePointerCancel);
  window.removeEventListener('blur', resetPointerDrift);
  document.documentElement.removeEventListener('pointerleave', resetPointerDrift);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  pointerMotion.removeEventListener('change', resetPointerDrift);
  reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
  stopInertiaLoop();
  setHudPointer(0, 0);
  inertia.initialized = false;
  inertia.targetCursorX = 0;
  inertia.targetCursorY = 0;
  previousPointer = undefined;
  window.clearTimeout(tailTimer);
  accentSkyRef.value?.style.removeProperty('--cursor-x');
  accentSkyRef.value?.style.removeProperty('--cursor-y');
  accentSkyRef.value?.style.removeProperty('--tail-opacity');
  if (import.meta.env.DEV) {
    delete (window as Window & { __spawnComet?: (kind?: CometKind) => void }).__spawnComet;
  }
  cometField?.dispose();
  cometField = null;
  registerBridge(null);
  registerLunarBridge(null);
  delete document.documentElement.dataset.ringPointer;
  engine?.dispose();
  engine = null;
  delete document.documentElement.dataset.uranusPointer;
  delete document.documentElement.dataset.moonPointer;
  delete document.documentElement.dataset.earthrisePointer;
  delete document.documentElement.dataset.marsPointer;
});
</script>

<template>
  <div v-show="!marsSkyVisible" ref="starfieldRef" class="starfield" aria-hidden="true">
    <img class="layer-galaxy" src="/textures/deep-sky.webp" alt="" fetchpriority="high" />
    <div class="layer-galaxy-veil" />
    <div class="layer-galaxy-veil is-uranus" />
    <div class="layer-galaxy-veil is-moon" />
    <canvas ref="starsCanvasRef" class="layer-stars" />
    <canvas ref="cometCanvasRef" class="layer-comets" />
    <div class="layer-dust"><canvas ref="dustCanvasRef" /></div>
    <div ref="accentSkyRef" class="accent-sky" :class="{ 'is-flying': isFlying }">
      <span
        v-for="star in accentStars"
        :key="`${star.x}-${star.y}`"
        class="accent-star"
        :class="{ 'is-twinkling': star.period > 0, 'has-drift': star.drift > 0 }"
        :style="{
          left: `${star.x}%`, top: `${star.y}%`,
          '--star-size': `${star.size}px`, '--period': `${star.period}s`,
          '--delay': `${star.delay}s`, '--drift': star.drift,
        }"
      />
    </div>
  </div>
  <div v-if="marsSkyVisible" class="mars-sky" aria-hidden="true" />
  <canvas
    ref="planetCanvasRef"
    class="space-canvas"
    :class="{ 'is-dimmed': isStarMapOpen }"
    aria-hidden="true"
  />
  <div v-if="currentWorld === 'saturn' && !isDetailView && !isFlying && !isStarMapOpen && !isHudClean && sceneReady"
    class="saturn-observation">
    <Transition name="scan">
      <div v-if="ringScan" class="ring-scan" :class="{ 'is-moon': ringScan.kind === 'moon' }" :style="scanPosition">
        <svg width="72" height="56" fill="none" stroke="currentColor" aria-hidden="true">
          <circle :r="ringScan.kind === 'moon' ? 14 : 6" :fill="ringScan.kind === 'moon' ? 'none' : '#121014a6'" />
          <circle v-if="ringScan.kind !== 'moon'" r="1.6" fill="currentColor" />
          <circle v-else r="18" stroke-dasharray="1.5 3.5" opacity=".7" />
          <path :d="ringScan.kind === 'moon' ? 'M11 11 L56 56 H72' : 'M5 5 L56 56 H72'" pathLength="1" />
        </svg>
        <div class="scan-label">
          <small>{{ ringScan.kind === 'moon' ? '♄　MOON SCAN · VI' : '♄　RING SCAN' }}</small>
          <strong>{{ ringScan.name }}</strong>
          <span v-if="ringScan.subtitle">{{ ringScan.subtitle }}</span>
          <span v-else>RADIUS　{{ ringScan.radius.toFixed(3) }} Rₛ</span>
          <em v-if="ringScan.action" class="scan-action">{{ ringScan.action }}</em>
        </div>
      </div>
    </Transition>
    <div class="ring-angle">
      Ring elevation　{{ ringElevation }}°
      <svg viewBox="0 0 86 35" width="86" height="35" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M3 32H84" opacity=".55" />
        <path d="M80 32A77 77 0 0 0 73 0" stroke-dasharray="1 4" />
        <g :transform="'rotate(' + (-ringElevation) + ' 3 32)'">
          <path d="M3 32H78" /><circle cx="53" cy="32" r="2" fill="currentColor" />
        </g>
      </svg>
    </div>
  </div>
  <div ref="marsDustRef" class="mars-handoff-dust" :data-phase="marsPhase" aria-hidden="true" />
  <Transition name="uranus-overlay">
    <div
      v-if="showUranusOverlay && !isDetailView"
      v-show="!isHudClean"
      class="uranus-overlay"
      :inert="isHudClean"
    >
      <template v-for="(moon, index) in profile.satellites" :key="moon.name">
        <component
          :is="moon.href ? 'a' : RouterLink"
          v-if="satellitePoints[index]?.visible"
          v-bind="moon.href
            ? { href: moon.href, target: moon.signal === 'GitHub' ? '_blank' : undefined, rel: 'noreferrer' }
            : { to: { path: '/uranus/profile', hash: moon.hash } }"
          class="uranus-satellite"
          :aria-label="`${moon.name} · ${moon.signal}`"
          :style="{
            left: satellitePoints[index]!.x + 'px',
            top: satellitePoints[index]!.y + 'px',
            '--moon-target': Math.max(22, Math.round(satellitePoints[index]!.diameter + 8)) + 'px',
          }"
          @mouseenter="pauseSatellites(true)"
          @mouseleave="pauseSatellites(false)"
          @focus="pauseSatellites(true)"
          @blur="pauseSatellites(false)"
        >
          <span class="uranus-satellite-target" aria-hidden="true" />
          <Transition name="uranus-label" mode="out-in">
            <span :key="satellitePoints[index]!.side" class="uranus-satellite-label" :class="`is-${satellitePoints[index]!.side}`">
              <strong>{{ moon.name }}</strong> · {{ moon.signal }}
            </span>
          </Transition>
        </component>
      </template>
      <p class="uranus-tilt">Axial tilt 97.77° <span>· Click to enter · Drag to spin</span></p>
    </div>
  </Transition>
  <Transition name="uranus-overlay">
    <div
      v-if="showUranusOverlay && isDetailView && timelinePoints.length"
      v-show="!isHudClean"
      class="uranus-overlay"
      :inert="isHudClean"
      role="group"
      lang="en"
      aria-label="Uranus ring timeline"
    >
      <template v-for="(milestone, index) in profile.trajectory" :key="milestone.year">
        <button
          v-if="timelinePoints[index]"
          type="button"
          class="uranus-milestone"
          :aria-label="`${milestone.year}: ${milestone.entry}`"
          :aria-pressed="index === selectedMilestone"
          :aria-controls="`uranus-year-${milestone.year}`"
          :style="{ left: `${timelinePoints[index].x}px`, top: `${timelinePoints[index].y}px` }"
          @click="selectMilestone(index, true)"
        >
          {{ milestone.year }}
        </button>
      </template>
    </div>
  </Transition>
  <Transition name="uranus-overlay">
    <span v-if="showUranusOverlay && !isHudClean && isDetailView && uranusHovered" class="uranus-return-hint" aria-hidden="true">
      Click planet to return
    </span>
  </Transition>
  <Transition name="uranus-overlay">
    <div
      v-if="showMoonOverlay && !isDetailView && moonBeaconItems.length"
      v-show="!isHudClean"
      class="luna-overlay"
      :inert="isHudClean"
      role="group"
      aria-label="Lunar crater lab stations"
    >
      <template v-for="item in moonBeaconItems" :key="item.id">
        <RouterLink
          v-if="item.visible"
          :to="lunarLabHashPath(item.id)"
          class="luna-beacon"
          :class="`is-${item.side}`"
          :style="{
            left: `${item.x.toFixed(1)}px`,
            top: `${item.y.toFixed(1)}px`,
            opacity: item.opacity.toFixed(3),
          }"
          :aria-label="`${item.lab.title} · ${item.lab.craterName} (${item.lab.coordLabel})`"
        >
          <span class="luna-reticle" aria-hidden="true">
            <span class="luna-reticle-core" />
          </span>
          <span class="luna-leader" aria-hidden="true" />
          <span class="luna-callout">
            <span class="luna-coord">{{ item.lab.coordLabel }} · {{ item.lab.craterName }}</span>
            <strong class="luna-title">{{ item.lab.title }}</strong>
          </span>
        </RouterLink>
      </template>
    </div>
  </Transition>
  <Transition name="uranus-overlay">
    <span
      v-if="showMoonOverlay && !isHudClean && !isDetailView && earthriseHovered"
      class="earthrise-hint"
      aria-hidden="true"
    >
      Click Earth to return home
    </span>
  </Transition>
  <Transition name="uranus-overlay">
    <span
      v-if="showMoonOverlay && !isHudClean && isDetailView && moonHovered"
      class="uranus-return-hint"
      aria-hidden="true"
    >
      Click Moon to return
    </span>
  </Transition>
</template>

<style scoped>
.starfield,
.mars-sky,
.mars-handoff-dust,
.space-canvas {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.mars-sky {
  background:
    radial-gradient(
      ellipse 46% 30% at -4% 43%,
      rgba(255, 206, 168, 0.78),
      rgba(255, 166, 126, 0.42) 34%,
      rgba(214, 125, 102, 0.14) 58%,
      transparent 78%
    ),
    radial-gradient(
      ellipse 92% 24% at 24% 45%,
      rgba(236, 164, 130, 0.34),
      rgba(176, 114, 102, 0.16) 54%,
      transparent 82%
    ),
    radial-gradient(
      ellipse 70% 28% at 86% 36%,
      rgba(116, 84, 122, 0.24),
      transparent 72%
    ),
    linear-gradient(
      180deg,
      #040710 0%,
      #090e1c 12%,
      #13192b 22%,
      #27253a 31%,
      #4d3c4d 37.5%,
      #845d5c 43%,
      #ae7c6a 48.5%,
      #9a6554 57%,
      #6f3d34 100%
    );
}

.mars-sky::before {
  content: '';
  position: absolute;
  inset: 0 0 46%;
  background: url('/textures/deep-sky.webp') 59% 21% / max(116vw, 960px) auto no-repeat;
  mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.94) 0%, rgba(0, 0, 0, 0.72) 40%, rgba(0, 0, 0, 0.16) 72%, transparent 95%);
  mix-blend-mode: screen;
  opacity: 0.9;
  filter: saturate(1.08) contrast(1.04);
}

.mars-sky::after {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 12% 9%, rgba(218, 229, 255, 0.56) 0.55px, transparent 1.45px),
    radial-gradient(circle at 22% 16%, rgba(246, 232, 222, 0.44) 0.5px, transparent 1.35px),
    radial-gradient(circle at 31% 7%, rgba(215, 228, 255, 0.52) 0.55px, transparent 1.45px),
    radial-gradient(circle at 38% 12%, rgba(242, 227, 218, 0.68) 0.7px, transparent 1.65px),
    radial-gradient(circle at 46% 21%, rgba(224, 222, 240, 0.42) 0.5px, transparent 1.3px),
    radial-gradient(circle at 53% 18%, rgba(211, 224, 252, 0.74) 0.7px, transparent 1.65px),
    radial-gradient(circle at 59% 11%, rgba(246, 224, 204, 0.48) 0.55px, transparent 1.4px),
    radial-gradient(circle at 64% 8%, rgba(214, 228, 255, 0.76) 0.75px, transparent 1.75px),
    radial-gradient(circle at 67% 22%, rgba(226, 218, 232, 0.56) 0.6px, transparent 1.45px),
    radial-gradient(circle at 73% 15%, rgba(216, 228, 252, 0.46) 0.55px, transparent 1.35px),
    radial-gradient(circle at 78% 14%, rgba(214, 226, 252, 0.72) 0.68px, transparent 1.6px),
    radial-gradient(circle at 83% 7%, rgba(245, 236, 228, 0.52) 0.55px, transparent 1.4px),
    radial-gradient(circle at 88% 24%, rgba(215, 224, 248, 0.46) 0.5px, transparent 1.35px),
    radial-gradient(circle at 93% 13%, rgba(220, 232, 255, 0.54) 0.6px, transparent 1.45px);
}

.mars-handoff-dust {
  z-index: 5;
  opacity: 0;
  overflow: hidden;
  background:
    radial-gradient(
      ellipse 84% 78% at 50% 48%,
      transparent 34%,
      rgba(28, 12, 16, 0.44) 76%,
      rgba(16, 7, 11, 0.72) 100%
    ),
    radial-gradient(
      ellipse 68% 48% at 18% 44%,
      rgba(244, 174, 130, 0.74),
      rgba(206, 124, 88, 0.34) 44%,
      transparent 74%
    ),
    radial-gradient(
      ellipse 72% 54% at 74% 58%,
      rgba(196, 114, 79, 0.62),
      rgba(145, 76, 59, 0.28) 48%,
      transparent 76%
    ),
    linear-gradient(
      180deg,
      #3c242b 0%,
      #7d473a 28%,
      #ae6a4c 52%,
      #7f4536 78%,
      #3c1f23 100%
    );
}

.mars-handoff-dust::before {
  content: '';
  position: absolute;
  inset: -12% -16%;
  background:
    radial-gradient(ellipse 56% 22% at 28% 36%, rgba(255, 206, 168, 0.34), transparent 70%),
    radial-gradient(ellipse 64% 26% at 68% 54%, rgba(235, 162, 119, 0.28), transparent 72%),
    radial-gradient(ellipse 52% 20% at 44% 72%, rgba(84, 38, 36, 0.34), transparent 70%),
    repeating-linear-gradient(
      -7deg,
      transparent 0 42px,
      rgba(255, 214, 184, 0.045) 42px 64px,
      transparent 64px 128px
    );
  filter: blur(18px);
}

.mars-handoff-dust[data-phase="landing"]::before,
.mars-handoff-dust[data-phase="ascent"]::before {
  animation: mars-dust-drift 2.4s ease-in-out infinite alternate;
}

.mars-handoff-dust::after {
  content: '';
  position: absolute;
  inset: 0;
  opacity: 0.2;
  mix-blend-mode: soft-light;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='d'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23d)'/%3E%3C/svg%3E");
}

@keyframes mars-dust-drift {
  from { transform: translate3d(-2.5%, 1.2%, 0) scale(1.02); }
  to { transform: translate3d(2.5%, -1.4%, 0) scale(1.06); }
}

:global(:root[data-ring-pointer] body),
:global(:root[data-mars-pointer] body) { cursor: pointer; }

.starfield {
  overflow: hidden;
}

.starfield canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.layer-galaxy {
  position: absolute;
  inset: -5%;
  width: 110%;
  height: 110%;
  object-fit: cover;
  object-position: center;
  opacity: 0.24;
  transform:
    translate3d(
      calc(var(--galaxy-pan, 0.5) * min(2.4vw, 26px) + var(--galaxy-cursor-x, 0px)),
      calc(var(--galaxy-lift, 0) * 3px + var(--galaxy-cursor-y, 0px)),
      0
    )
    rotate(calc(var(--galaxy-progress, 0) * -2.8deg + var(--flight-bank, 0deg) * 0.45))
    scale(calc(1 + var(--galaxy-progress, 0) * 0.035 + var(--flight-surge, 0) * 0.008));
}

.layer-galaxy-veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse at 64% 52%, rgba(92, 38, 22, 0.28), transparent 62%),
    radial-gradient(ellipse at 32% 66%, rgba(12, 8, 12, 0.34), transparent 58%);
  opacity: var(--flight-progress, 0);
}

.layer-galaxy-veil.is-uranus {
  background:
    radial-gradient(ellipse at 68% 48%, rgba(44, 120, 134, 0.22), transparent 60%),
    radial-gradient(ellipse at 28% 72%, rgba(12, 38, 52, 0.24), transparent 58%);
  opacity: var(--uranus-progress, 0);
}

.layer-galaxy-veil.is-moon {
  background:
    radial-gradient(ellipse at 64% 48%, rgba(116, 143, 188, 0.055), transparent 58%),
    radial-gradient(ellipse at 26% 74%, rgba(4, 9, 20, 0.42), transparent 58%);
  opacity: var(--moon-progress, 0);
}

.layer-stars,
.layer-comets,
.accent-sky {
  transform: translate3d(
      calc(var(--stars-pan, 0.5) * min(7vw, 48px) + var(--stars-cursor-x, 0px)),
      calc(var(--stars-lift, 0) * 8px + var(--stars-cursor-y, 0px)),
      0
    )
    rotate(var(--flight-bank, 0deg))
    scale(calc(1.1 + var(--flight-surge, 0) * 0.016));
}

.accent-sky {
  position: absolute;
  inset: 0;
  transition: opacity 280ms ease;
}

.accent-sky.is-flying {
  opacity: 0.45;
}

.accent-star {
  position: absolute;
  transform: translate3d(calc(var(--cursor-x, 0px) * var(--drift)), calc(var(--cursor-y, 0px) * var(--drift)), 0);
  transition: transform 420ms cubic-bezier(0.2, 0.7, 0.2, 1);
}

.accent-star::before {
  content: '';
  display: block;
  width: var(--star-size);
  height: var(--star-size);
  border-radius: 50%;
  background: color-mix(in srgb, #f2f7ff 70%, var(--accent));
  box-shadow: 0 0 6px 1px color-mix(in srgb, var(--accent) 40%, transparent);
  opacity: 0.38;
  transition: background-color 480ms ease, box-shadow 480ms ease;
}

.accent-star.has-drift::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: calc(var(--tail-length, 0px) * var(--drift));
  height: 1.25px;
  border-radius: 50%;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, #f2f7ff 72%, var(--accent)),
    color-mix(in srgb, var(--accent) 44%, transparent) 42%,
    transparent
  );
  opacity: var(--tail-opacity, 0);
  transform-origin: left center;
  transform: translateY(-50%) rotate(var(--tail-angle, 0rad));
  transition: opacity 240ms ease-out;
}

.is-twinkling::before {
  animation: faint-glimmer var(--period) ease-in-out var(--delay) infinite;
}

.accent-star.is-twinkling:not(.has-drift)::before {
  position: absolute;
  inset: -13px;
  width: 28px;
  height: 28px;
  background:
    radial-gradient(ellipse 50% 4%, white, transparent),
    radial-gradient(ellipse 4% 50%, white, transparent),
    radial-gradient(circle, #fff 3%, #a8caff55 13%, transparent 56%);
  box-shadow: none;
}

@keyframes faint-glimmer {
  0%, 63%, 100% { opacity: 0.16; }
  81% { opacity: 0.68; }
}

.layer-dust {
  position: absolute;
  inset: -5%;
  transform: translate3d(
      calc(var(--dust-pan, 0.5) * min(28vw, 180px) + var(--dust-cursor-x, 0px)),
      calc(var(--dust-lift, 0) * 28px + var(--dust-cursor-y, 0px)),
      0
    )
    rotate(calc(var(--flight-bank, 0deg) * 1.35))
    scale(calc(1 + var(--flight-surge, 0) * 0.032));
}

@media (prefers-reduced-motion: no-preference) {
  .layer-dust canvas { animation: dust-drift 44s ease-in-out infinite alternate; }
}

@keyframes dust-drift {
  from { transform: translate(-2%, 1.5%); opacity: .55; }
  to { transform: translate(2%, -1.5%); opacity: .96; }
}

.space-canvas {
  transition: opacity 380ms ease;
}

.space-canvas.is-dimmed {
  opacity: 0.52;
}

.uranus-overlay {
  position: fixed;
  inset: 0;
  z-index: 5;
  pointer-events: none;
}

.uranus-milestone {
  position: absolute;
  min-height: 38px;
  padding: 0 8px 0 26px;
  transform: translate(-13px, -50%);
  pointer-events: auto;
  color: #b3cad4;
  font: 500 15px/1.2 var(--font-ui);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 8px #04070e, 0 1px 14px #04070e;
}

.uranus-milestone::before {
  content: '';
  position: absolute;
  inset: 50% auto auto 12px;
  width: 7px;
  height: 7px;
  border: 1px solid #b3cad4;
  border-radius: 50%;
  background: #10242c;
  transform: translate(-50%, -50%);
}

.uranus-milestone:is(:hover, :focus-visible, [aria-pressed="true"]) {
  color: var(--accent);
}

.uranus-milestone[aria-pressed="true"]::before {
  background: #e4ffff;
  border-color: #e4ffff;
  box-shadow: 0 0 9px 2px #9cd8dbb3;
}

.uranus-satellite {
  position: absolute;
  width: var(--moon-target);
  height: var(--moon-target);
  transform: translate(-50%, -50%);
  pointer-events: auto;
  color: #cfe4ec;
  font: italic 12.5px/1.25 var(--font-ui);
  letter-spacing: 0.025em;
  text-decoration: none;
  text-shadow: 0 1px 10px #04070e, 0 0 16px #04070e;
  white-space: nowrap;
  transition: color 180ms ease;
}

.uranus-satellite-target {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  box-shadow: 0 0 12px rgba(156, 216, 219, 0.22);
  transition: box-shadow 200ms ease, outline-color 200ms ease;
}

.uranus-satellite-label {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(4, 9, 18, 0.42);
  border: 1px solid transparent;
  transition: border-color 180ms ease, background-color 180ms ease;
}

.uranus-satellite-label.is-left { right: calc(100% + 8px); }
.uranus-satellite-label.is-right { left: calc(100% + 8px); }

.uranus-label-leave-active { transition: opacity 110ms ease-in; }
.uranus-label-enter-active { transition: opacity 150ms ease-out; }
.uranus-label-leave-to, .uranus-label-enter-from { opacity: 0; }

.uranus-satellite-label strong {
  font-weight: 500;
  font-style: normal;
  color: #edf9fb;
}

.uranus-satellite:is(:hover, :focus-visible) .uranus-satellite-target {
  outline: 1px solid color-mix(in srgb, var(--accent) 72%, transparent);
  outline-offset: 3px;
  box-shadow: 0 0 16px rgba(156, 216, 219, 0.48);
}

.uranus-satellite:is(:hover, :focus-visible) .uranus-satellite-label {
  border-color: color-mix(in srgb, var(--accent) 34%, transparent);
  background: rgba(7, 16, 28, 0.72);
}

.uranus-satellite:hover, .uranus-satellite:focus-visible { color: var(--accent); }

.saturn-observation {
  position: fixed;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse 52% 54% at 7% 47%, #02050ae0 19%, #02050a99 48%, transparent 78%),
    linear-gradient(0deg,#010309b0,transparent 24%);
}
.ring-scan {
  position: absolute;
  left: 0;
  top: 0;
  color: #ffe0a4;
  filter: drop-shadow(0 1px 4px #050506ae);
  transform: translate3d(var(--rx, 0px), var(--ry, 0px), 0);
  transition: transform 80ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}
.ring-scan svg {
  position: absolute;
  overflow: visible;
  filter: drop-shadow(0 1px 1px #09070a);
  transform-origin: top left;
  transform: scale(var(--dx), var(--dy));
}
.ring-scan path { stroke-dasharray: 1; transition: stroke-dashoffset 190ms ease-out; }
.scan-label {
  position: absolute;
  left: calc(151px * var(--dx));
  top: calc(56px * var(--dy));
  width: 158px;
  box-sizing: border-box;
  margin: -40px 0 0 -79px;
  padding: 11px 15px;
  display: grid;
  gap: 5px;
  font: 10px/1.2 var(--mono);
  letter-spacing: .09em;
  background: linear-gradient(112deg,#28221be8,#080e17ee 75%);
  border-block: 1px solid #ffdc968c;
  clip-path: polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px);
  transition: opacity 130ms 135ms, transform 160ms 135ms;
}
.scan-label strong { color: #fff8ed; font: 21px/1.1 var(--font-display); letter-spacing: 0; }
.scan-label span { color: #d7d3ca; font-variant-numeric: tabular-nums; }
.ring-scan.is-moon .scan-label {
  width: 176px;
  left: calc(160px * var(--dx));
  margin: -48px 0 0 -88px;
  border-block-color: #f8be72a6;
}
.scan-action {
  font-style: normal;
  font-size: 9px;
  letter-spacing: 0.12em;
  color: #f8d394;
  padding-top: 4px;
  margin-top: 1px;
  border-top: 1px solid rgba(248, 211, 148, 0.2);
}
.scan-enter-from path, .scan-leave-to path { stroke-dashoffset: 1; }
.scan-enter-from .scan-label, .scan-leave-to .scan-label {
  opacity: 0;
  transform: translate(calc(-10px * var(--dx)),calc(-6px * var(--dy)));
}
.scan-leave-active .scan-label { transition-delay: 0ms; }
.scan-leave-active path { transition-delay: 85ms; }
.scan-enter-active, .scan-leave-active {
  transition: opacity 290ms, transform 80ms cubic-bezier(0.22, 1, 0.36, 1);
}
.scan-enter-from, .scan-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .ring-scan, .ring-scan path, .ring-scan .scan-label { transition: none; }
}
.ring-angle {
  position: absolute;
  bottom: 7svh;
  right: var(--gutter);
  display: flex;
  align-items: center;
  gap: 14px;
  color: var(--accent);
  font: 12px var(--mono);
  letter-spacing: .16em;
  text-transform: uppercase;
}
@media (max-width: 760px) {
  .saturn-observation { background: linear-gradient(0deg,#02040a 4%,#02040a90 37%,transparent 57%); }
  .ring-angle { top: min(54svh, calc(100svh - 358px)); bottom: auto; font-size: 9px; gap: 6px; }
  .ring-angle svg { width: 54px; }
}

.uranus-tilt, .uranus-return-hint {
  position: fixed;
  bottom: clamp(60px, 7svh, 92px);
  right: var(--gutter);
  z-index: 5;
  margin: 0;
  color: var(--accent);
  font: italic 13px/1.4 var(--font-ui);
  pointer-events: none;
  text-shadow: 0 1px 12px #04070e;
}

.uranus-return-hint {
  right: auto;
  left: var(--gutter);
  bottom: clamp(54px, 8svh, 88px);
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid rgba(156, 216, 219, 0.28);
  background: rgba(5, 11, 22, 0.62);
}
.uranus-overlay-enter-active, .uranus-overlay-leave-active { transition: opacity 220ms ease; }
.uranus-overlay-leave-active, .uranus-overlay-leave-active * { pointer-events: none; }
.uranus-overlay-enter-from, .uranus-overlay-leave-to { opacity: 0; }

:global(:root[data-uranus-pointer="ready"] body) { cursor: grab; }
:global(:root[data-uranus-pointer="active"] body) { cursor: grabbing; user-select: none; }
:global(:root[data-moon-pointer="ready"] body) { cursor: grab; }
:global(:root[data-moon-pointer="active"] body) { cursor: grabbing; user-select: none; }
:global(:root[data-earthrise-pointer] body) { cursor: pointer; }

.luna-overlay {
  position: fixed;
  inset: 0;
  z-index: 5;
  pointer-events: none;
}

.luna-beacon {
  position: absolute;
  display: inline-flex;
  align-items: center;
  transform: translate(-11px, -50%);
  pointer-events: auto;
  text-decoration: none;
  color: #dce6f4;
  transition: opacity 180ms ease;
}

.luna-beacon.is-left {
  flex-direction: row-reverse;
  transform: translate(calc(-100% + 11px), -50%);
}

.luna-reticle {
  position: relative;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid rgba(217, 228, 242, 0.45);
  background: rgba(6, 11, 20, 0.34);
  box-shadow: 0 0 10px rgba(217, 228, 242, 0.18);
  transition: border-color 180ms ease, box-shadow 180ms ease, transform 180ms ease;
}

.luna-reticle-core {
  width: 4.5px;
  height: 4.5px;
  border-radius: 50%;
  background: #edf4ff;
  box-shadow: 0 0 8px rgba(217, 228, 242, 0.9);
}

.luna-leader {
  width: 22px;
  height: 1px;
  flex-shrink: 0;
  background: linear-gradient(90deg, rgba(217, 228, 242, 0.65), rgba(217, 228, 242, 0.25));
  transition: width 180ms ease, background-color 180ms ease;
}

.luna-beacon.is-left .luna-leader {
  background: linear-gradient(270deg, rgba(217, 228, 242, 0.65), rgba(217, 228, 242, 0.25));
}

.luna-callout {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(217, 228, 242, 0.18);
  background: rgba(7, 12, 22, 0.62);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  text-shadow: 0 1px 10px #04070e;
  white-space: nowrap;
  transition: border-color 180ms ease, background-color 180ms ease, box-shadow 180ms ease;
}

.luna-beacon.is-left .luna-callout {
  text-align: right;
}

.luna-coord {
  font: 9.5px/1.2 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(217, 228, 242, 0.68);
}

.luna-title {
  font: 500 13px/1.2 var(--font-ui);
  letter-spacing: 0.015em;
  color: #f1f6ff;
}

.luna-beacon:is(:hover, :focus-visible) .luna-reticle {
  border-color: #f0f7ff;
  box-shadow: 0 0 16px rgba(217, 228, 242, 0.62);
  transform: scale(1.1);
}

.luna-beacon:is(:hover, :focus-visible) .luna-leader {
  width: 28px;
}

.luna-beacon:is(:hover, :focus-visible) .luna-callout {
  border-color: rgba(217, 228, 242, 0.52);
  background: rgba(11, 18, 32, 0.82);
  box-shadow: 0 8px 22px rgba(2, 5, 12, 0.55);
}

.earthrise-hint {
  position: fixed;
  top: 76px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(116, 206, 255, 0.34);
  background: rgba(6, 12, 24, 0.72);
  color: #a8d9ff;
  font: italic 12.5px/1.3 var(--font-ui);
  pointer-events: none;
  text-shadow: 0 1px 10px #04070e;
}

@media (max-width: 760px) {
  .uranus-satellite, .uranus-return-hint, .luna-overlay, .earthrise-hint { display: none; }
  .uranus-tilt {
    top: 66px;
    right: var(--gutter);
    bottom: auto;
    font-size: 11.5px;
    opacity: 0.78;
  }
  .uranus-tilt span { display: none; }
  .layer-galaxy {
    object-position: 56% center;
    opacity: 0.82;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mars-handoff-dust[data-phase="landing"]::before,
  .mars-handoff-dust[data-phase="ascent"]::before {
    animation: none;
  }
  .uranus-overlay-enter-active, .uranus-overlay-leave-active,
  .uranus-label-enter-active, .uranus-label-leave-active { transition: none; }
  .layer-galaxy {
    transform: none;
  }
  .layer-stars,
  .layer-comets,
  .accent-sky {
    transform: scale(1.1);
  }
  .accent-star {
    transform: none;
    transition: none;
  }
  .is-twinkling::before {
    animation: none;
  }
  .accent-star.has-drift::after {
    display: none;
  }
  .layer-dust {
    transform: none;
  }
}
</style>
