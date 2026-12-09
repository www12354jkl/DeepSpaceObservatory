<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { FEATURED_NOTES } from '@/data/featuredNotes';
import { WORLDS, type WorldKey } from '@/config/worlds';
import { useFlight } from '@/composables/useFlight';

type DialogPhase = 'closed' | 'opening' | 'open' | 'closing';
type HighlightOrbit = 'earth' | 'mars' | 'saturn' | 'uranus';

interface HoveredTarget {
  navId: string;
  orbitKey: HighlightOrbit;
  isSatellite: boolean;
  label: string;
  metric: string;
  summary: string;
  color: string;
  isChineseSummary?: boolean;
}

interface RouteArc {
  w: number;
  h: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
  targetScale: number;
  fromColor: string;
  toColor: string;
}

interface AstrolabeTick {
  key: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  major: boolean;
  cardinal: boolean;
}

const WORLD_COLORS: Record<WorldKey, string> = {
  earth: '#74ceff',
  moon: '#dce6f4',
  mars: '#ff967b',
  saturn: '#ebd59b',
  uranus: '#9cd8db',
};

// 生成严格同心于 800×500 (1.6:1) 倾斜黄道面的 360° 天文刻度环（72 道法向等长刻线）
const ASTRO_W = 800;
const ASTRO_H = 500;
const ASTRO_CX = 400;
const ASTRO_CY = 250;
const ASTRO_RX = 374;
const ASTRO_RY = 232;
const LAUNCH_FLASH_MS = 120;
const CRT_CLOSE_FALLBACK_MS = 550;

const ASTROLABE_TICKS: AstrolabeTick[] = Array.from({ length: 72 }, (_, idx) => {
  const deg = idx * 5;
  const rad = ((deg - 90) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const px = ASTRO_CX + ASTRO_RX * cos;
  const py = ASTRO_CY + ASTRO_RY * sin;
  // 椭圆外法向量（归一化），保证倾斜环上每道刻度垂直于环缘且长度均匀
  const nxRaw = cos / ASTRO_RX;
  const nyRaw = sin / ASTRO_RY;
  const nLen = Math.hypot(nxRaw, nyRaw) || 1;
  const nx = nxRaw / nLen;
  const ny = nyRaw / nLen;

  const cardinal = deg % 90 === 0;
  const major = deg % 30 === 0;
  const len = cardinal ? 12 : major ? 8.5 : 4.5;

  return {
    key: deg,
    x1: +(px - nx * len).toFixed(2),
    y1: +(py - ny * len).toFixed(2),
    x2: +px.toFixed(2),
    y2: +py.toFixed(2),
    major,
    cardinal,
  };
});

const router = useRouter();
const route = useRoute();
const dialogRef = ref<HTMLDialogElement | null>(null);
const panelRef = ref<HTMLDivElement | null>(null);
const solarSystemRef = ref<HTMLDivElement | null>(null);
const { currentWorld, isFlying, isStarMapOpen, toggleStarMap } = useFlight();

const dialogPhase = ref<DialogPhase>('closed');
const hoveredTarget = ref<HoveredTarget | null>(null);
const routeArc = ref<RouteArc | null>(null);
const launchPath = ref<string | null>(null);
const sheenActive = ref(false);

const routePath = computed(() => {
  const arc = routeArc.value;
  return arc ? `M ${arc.x1} ${arc.y1} Q ${arc.cx} ${arc.cy} ${arc.x2} ${arc.y2}` : '';
});
const targetAccent = computed(() => {
  const target = hoveredTarget.value;
  return target ? WORLDS[target.navId === 'moon' ? 'moon' : target.orbitKey].accent : undefined;
});

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let mapFrame = 0;
let previousFrame: number | undefined;
let mapElapsed = 0;
let stageHovered = false;
let focusPaused = false;
let openRaf = 0;
let closeTimer: number | null = null;

interface OrbitState {
  body: HTMLElement;
  radius: number;
  phase: number;
  turnRate: number;
}

let orbitStates: OrbitState[] = [];
let moonEl: HTMLElement | null = null;
let marsSatStates: { el: HTMLElement; baseAngle: number }[] = [];
let stageWidth = 0;
let stageHeight = 0;
let moonRx = 22;
let moonRy = 14;
let satRx = 41;
let satRy = 26;

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const isMapPaused = () => stageHovered || hoveredTarget.value !== null || focusPaused;

const currentNavId = computed(() => {
  const activeSlug = typeof route.params.slug === 'string' ? route.params.slug : undefined;
  if (currentWorld.value === 'mars' && activeSlug) return `note:${activeSlug}`;
  return currentWorld.value;
});

const currentLocationColor = computed(() => {
  if (currentNavId.value.startsWith('note:')) return '#ffd6b5';
  return WORLD_COLORS[currentWorld.value];
});
const currentLocationLabel = computed(() =>
  currentNavId.value.startsWith('note:') ? 'Mars Satellite' : WORLDS[currentWorld.value].name,
);

const earthHoverPayload: HoveredTarget = {
  navId: 'earth',
  orbitKey: 'earth',
  isSatellite: false,
  label: 'Earth',
  metric: `${WORLDS.earth.au.toFixed(2)} AU`,
  summary: `${WORLDS.earth.section} · Live Astronomical Observatory`,
  color: WORLD_COLORS.earth,
};

const moonHoverPayload: HoveredTarget = {
  navId: 'moon',
  orbitKey: 'earth',
  isSatellite: true,
  label: 'Luna',
  metric: 'Earth Satellite',
  summary: 'Projects & Interactive Experiments',
  color: WORLD_COLORS.moon,
};

const marsHoverPayload: HoveredTarget = {
  navId: 'mars',
  orbitKey: 'mars',
  isSatellite: false,
  label: 'Mars',
  metric: `${WORLDS.mars.au.toFixed(2)} AU`,
  summary: `Obsidian Notes · ${FEATURED_NOTES.length} featured satellites`,
  color: WORLD_COLORS.mars,
};

const saturnHoverPayload: HoveredTarget = {
  navId: 'saturn',
  orbitKey: 'saturn',
  isSatellite: false,
  label: 'Saturn',
  metric: '9.58 AU',
  summary: 'AI Token Telemetry · Planned 3D Rings',
  color: WORLD_COLORS.saturn,
};

const uranusHoverPayload: HoveredTarget = {
  navId: 'uranus',
  orbitKey: 'uranus',
  isSatellite: false,
  label: 'Uranus',
  metric: `${WORLDS.uranus.au.toFixed(2)} AU`,
  summary: 'About & Profile',
  color: WORLD_COLORS.uranus,
};

function makeNoteHoverPayload(note: (typeof FEATURED_NOTES)[number]): HoveredTarget {
  return {
    navId: `note:${note.slug}`,
    orbitKey: 'mars',
    isSatellite: true,
    label: 'Mars Satellite',
    metric: 'Note',
    summary: note.title,
    color: '#ffd6b5',
    isChineseSummary: true,
  };
}

function measureStageSize() {
  const root = solarSystemRef.value;
  if (!root) return;
  stageWidth = root.clientWidth;
  stageHeight = root.clientHeight;
  // 按画布比例同步卫星轨半轴，确保地球+月球包络、火星+卫星包络及相邻行星在全 360° 与小屏下连边缘都不相交
  moonRx = clampVal(stageWidth * 0.031, 13.5, 22.5);
  moonRy = clampVal(stageHeight * 0.033, 11, 15.5);
  satRx = clampVal(stageWidth * 0.05, 18.5, 37.5);
  satRy = clampVal(stageHeight * 0.05, 13, 23.5);
  root.style.setProperty('--moon-rx', `${moonRx.toFixed(2)}px`);
  root.style.setProperty('--moon-ry', `${moonRy.toFixed(2)}px`);
  root.style.setProperty('--sat-rx', `${satRx.toFixed(2)}px`);
  root.style.setProperty('--sat-ry', `${satRy.toFixed(2)}px`);
}

function cacheOrbitElements() {
  const root = solarSystemRef.value;
  if (!root) return;
  measureStageSize();
  orbitStates = [...root.querySelectorAll<HTMLElement>('.orbit')].map((orbit) => ({
    body: orbit.querySelector<HTMLElement>('.orbit-body')!,
    radius: Number(orbit.style.getPropertyValue('--orbit')),
    phase: (Number(orbit.dataset.phase) * Math.PI) / 180,
    turnRate: (2 * Math.PI) / Number(orbit.dataset.period),
  }));
  moonEl = root.querySelector<HTMLElement>('.orbit-moon');
  marsSatStates = [...root.querySelectorAll<HTMLElement>('.orbit-note')].map((el) => ({
    el,
    baseAngle: Number(el.dataset.satAngle),
  }));
}

function drawMap() {
  if (stageWidth <= 0 || stageHeight <= 0) measureStageSize();
  for (const { body, radius, phase, turnRate } of orbitStates) {
    const angle = phase + mapElapsed * turnRate;
    const x = (radius / 100) * stageWidth * Math.cos(angle);
    const y = (radius / 100) * stageHeight * Math.sin(angle);
    body.style.transform = `translate3d(${x.toFixed(3)}px, ${y.toFixed(3)}px, 0)`;
  }
  if (moonEl) {
    const moonAngle = -0.5 + (mapElapsed * Math.PI) / 4.5;
    const mx = moonRx * Math.cos(moonAngle);
    const my = moonRy * Math.sin(moonAngle);
    moonEl.style.transform = `translate3d(${mx.toFixed(3)}px, ${my.toFixed(3)}px, 0)`;
  }
  const tilt = (-10 * Math.PI) / 180;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  for (const sat of marsSatStates) {
    const angle = sat.baseAngle + mapElapsed * 0.14;
    const rx = satRx * Math.cos(angle);
    const ry = satRy * Math.sin(angle);
    const sx = rx * cosT - ry * sinT;
    const sy = rx * sinT + ry * cosT;
    sat.el.style.transform = `translate3d(${sx.toFixed(3)}px, ${sy.toFixed(3)}px, 0)`;
  }
}

function computeRouteArc(target: HoveredTarget | null) {
  const root = solarSystemRef.value;
  if (!root || !target || target.navId === currentNavId.value) {
    routeArc.value = null;
    return;
  }
  const fromEl = root.querySelector<HTMLElement>(`[data-nav-id="${currentNavId.value}"] .map-disc`);
  const toEl = root.querySelector<HTMLElement>(`[data-nav-id="${target.navId}"] .map-disc`);
  if (!fromEl || !toEl) {
    routeArc.value = null;
    return;
  }

  const rootRect = root.getBoundingClientRect();
  if (rootRect.width <= 0 || rootRect.height <= 0) {
    routeArc.value = null;
    return;
  }

  // Undo the opening panel's scale when measuring positions for the SVG.
  const { clientWidth: w, clientHeight: h } = root;
  const scaleX = w / rootRect.width;
  const scaleY = h / rootRect.height;
  const fRect = fromEl.getBoundingClientRect();
  const tRect = toEl.getBoundingClientRect();
  const x1 = (fRect.left + fRect.width / 2 - rootRect.left) * scaleX;
  const y1 = (fRect.top + fRect.height / 2 - rootRect.top) * scaleY;
  const x2 = (tRect.left + tRect.width / 2 - rootRect.left) * scaleX;
  const y2 = (tRect.top + tRect.height / 2 - rootRect.top) * scaleY;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 14) {
    routeArc.value = null;
    return;
  }

  // Bow the preview away from the Sun.
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const sunX = w * 0.5;
  const sunY = h * 0.5;
  const nx = -dy / dist;
  const ny = dx / dist;
  const awayDot = (mx - sunX) * nx + (my - sunY) * ny;
  const bowSign = awayDot >= 0 ? 1 : -1;
  const bow = Math.min(68, Math.max(20, dist * 0.18));

  routeArc.value = {
    w,
    h,
    x1,
    y1,
    cx: mx + nx * bow * bowSign,
    cy: my + ny * bow * bowSign,
    x2,
    y2,
    targetScale: clampVal(toEl.offsetWidth / 16, 0.55, 1.3),
    fromColor: currentLocationColor.value,
    toColor: target.color,
  };
}

function setHover(target: HoveredTarget) {
  if (!isStarMapOpen.value || hoveredTarget.value?.navId === target.navId) return;
  hoveredTarget.value = target;
  computeRouteArc(target);
}

function clearHover(navId?: string) {
  if (!isStarMapOpen.value) return;
  if (navId && hoveredTarget.value?.navId !== navId) return;
  hoveredTarget.value = null;
  routeArc.value = null;
}

function handlePanelPointerMove(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || motionQuery.matches || !panelRef.value) return;
  const rect = panelRef.value.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  panelRef.value.style.setProperty('--sheen-x', `${x.toFixed(1)}px`);
  panelRef.value.style.setProperty('--sheen-y', `${y.toFixed(1)}px`);
  sheenActive.value = true;
}

function handlePanelPointerLeave() {
  sheenActive.value = false;
}

function animateMap(time: number) {
  if (!dialogRef.value?.open || motionQuery.matches) return;
  const dt = Math.min((time - (previousFrame ?? time)) / 1000, 0.05);
  previousFrame = time;
  if (!isMapPaused()) {
    mapElapsed += dt;
    drawMap();
  }
  mapFrame = requestAnimationFrame(animateMap);
}

function updateMapMotion() {
  cancelAnimationFrame(mapFrame);
  previousFrame = undefined;
  if (dialogRef.value?.open && dialogPhase.value !== 'closing' && !motionQuery.matches) {
    mapFrame = requestAnimationFrame(animateMap);
  }
}

function clearTransitionTimers() {
  cancelAnimationFrame(openRaf);
  openRaf = 0;
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
}

function finishClose(el: HTMLDialogElement) {
  clearTransitionTimers();
  const path = launchPath.value;
  launchPath.value = null;
  dialogPhase.value = 'closed';
  if (el.open) el.close();
  updateMapMotion();
  if (path) void router.push(path);
}

function handlePanelAnimationEnd() {
  const el = dialogRef.value;
  if (el && dialogPhase.value === 'closing' && !isStarMapOpen.value) {
    finishClose(el);
  }
}

watch(isStarMapOpen, (open) => {
  const el = dialogRef.value;
  if (!el) return;
  clearTransitionTimers();

  if (open) {
    launchPath.value = null;
    stageHovered = false;
    focusPaused = false;
    sheenActive.value = false;
    hoveredTarget.value = null;
    routeArc.value = null;
    if (!el.open) el.showModal();
    cacheOrbitElements();
    drawMap();

    if (motionQuery.matches) {
      dialogPhase.value = 'open';
    } else {
      dialogPhase.value = 'opening';
      void el.offsetWidth;
      openRaf = requestAnimationFrame(() => {
        openRaf = 0;
        if (isStarMapOpen.value) {
          dialogPhase.value = 'open';
        }
      });
    }
    updateMapMotion();
  } else {
    const launching = launchPath.value !== null;
    if (!launching) {
      hoveredTarget.value = null;
      routeArc.value = null;
    }
    sheenActive.value = false;
    if (!el.open || motionQuery.matches) {
      finishClose(el);
    } else {
      dialogPhase.value = 'closing';
      updateMapMotion();
      closeTimer = window.setTimeout(() => {
        if (!isStarMapOpen.value) finishClose(el);
      }, CRT_CLOSE_FALLBACK_MS + (launching ? LAUNCH_FLASH_MS : 0));
    }
  }
});

function handleNativeClose() {
  if (dialogRef.value?.open) return;
  clearTransitionTimers();
  launchPath.value = null;
  hoveredTarget.value = null;
  routeArc.value = null;
  sheenActive.value = false;
  dialogPhase.value = 'closed';
  if (isStarMapOpen.value) toggleStarMap(false);
  updateMapMotion();
}

function handleBackdropClick(event: MouseEvent) {
  if (event.target === dialogRef.value) {
    toggleStarMap(false);
  }
}

function go(path: string, target: HoveredTarget) {
  if (!isStarMapOpen.value) return;
  if (path !== route.path) {
    setHover(target);
    launchPath.value = path;
  }
  toggleStarMap(false);
}

function isCurrentLocation(world: string, noteSlug?: string): boolean {
  if (isFlying.value) return false;
  const activeSlug = typeof route.params.slug === 'string' ? route.params.slug : undefined;
  if (noteSlug) return currentWorld.value === 'mars' && activeSlug === noteSlug;
  return currentWorld.value === world && !activeSlug;
}

function handleResize() {
  if (!dialogRef.value?.open || dialogPhase.value === 'closing') return;
  measureStageSize();
  drawMap();
  if (hoveredTarget.value) {
    computeRouteArc(hoveredTarget.value);
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key.toLowerCase() !== 'm' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  toggleStarMap();
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  window.addEventListener('resize', handleResize);
  motionQuery.addEventListener('change', updateMapMotion);
});

onBeforeUnmount(() => {
  clearTransitionTimers();
  cancelAnimationFrame(mapFrame);
  window.removeEventListener('keydown', handleKeydown);
  window.removeEventListener('resize', handleResize);
  motionQuery.removeEventListener('change', updateMapMotion);
});
</script>

<template>
  <dialog
    ref="dialogRef"
    class="star-map"
    :data-phase="dialogPhase"
    :data-launching="launchPath !== null || undefined"
    :style="launchPath ? { '--crt-delay': `${LAUNCH_FLASH_MS}ms`, '--shutdown-accent': targetAccent } : undefined"
    aria-labelledby="map-title"
    @cancel.prevent="toggleStarMap(false)"
    @close="handleNativeClose"
    @click="handleBackdropClick"
  >
    <div
      ref="panelRef"
      class="map-panel"
      :class="{ 'has-sheen': sheenActive }"
      @animationend.self="handlePanelAnimationEnd"
      @pointermove="handlePanelPointerMove"
      @pointerleave="handlePanelPointerLeave"
    >
      <div class="panel-grain" aria-hidden="true" />
      <div class="panel-border-sheen" aria-hidden="true" />

      <header class="map-header">
        <div>
          <p class="map-eyebrow">NAVIGATION CHART · HELIOCENTRIC</p>
          <h2 id="map-title">Solar System Atlas</h2>
          <p class="map-subtitle">
            Select a celestial body or directory node to plot an orbital transfer.
          </p>
        </div>
        <button type="button" class="map-close" @click="toggleStarMap(false)">
          <span class="close-x" aria-hidden="true">×</span>
          Close
          <kbd>Esc</kbd>
        </button>
      </header>

      <div class="map-body">
        <!-- 左侧：宽幅微 2.5D 倾斜 360° 精密天文星盘 -->
        <section class="orrery-pane" aria-label="Heliocentric Orrery">
          <div
            ref="solarSystemRef"
            class="solar-system"
            :class="{ 'has-hover': Boolean(hoveredTarget) }"
            @pointerenter="stageHovered = true"
            @pointerleave="stageHovered = false; clearHover()"
            @focusin="focusPaused = true"
            @focusout="focusPaused = false"
          >
            <!-- 360° 精密天文刻度环与天赤道基准线 -->
            <svg
              class="astrolabe-svg"
              :viewBox="`0 0 ${ASTRO_W} ${ASTRO_H}`"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <!-- 十字基准轴（太阳中心留空） -->
              <line class="astro-axis" :x1="ASTRO_CX" y1="18" :x2="ASTRO_CX" y2="210" />
              <line class="astro-axis" :x1="ASTRO_CX" y1="290" :x2="ASTRO_CX" y2="482" />
              <line class="astro-axis" x1="26" :y1="ASTRO_CY" x2="352" :y2="ASTRO_CY" />
              <line class="astro-axis" x1="448" :y1="ASTRO_CY" x2="774" :y2="ASTRO_CY" />

              <!-- 外双圈 360° 刻度带 -->
              <ellipse
                class="astro-ring-outer"
                :cx="ASTRO_CX"
                :cy="ASTRO_CY"
                :rx="ASTRO_RX"
                :ry="ASTRO_RY"
              />
              <ellipse
                class="astro-ring-inner"
                :cx="ASTRO_CX"
                :cy="ASTRO_CY"
                :rx="ASTRO_RX - 9"
                :ry="ASTRO_RY - 6"
              />

              <line
                v-for="tick in ASTROLABE_TICKS"
                :key="tick.key"
                class="astro-tick"
                :class="{ 'is-major': tick.major, 'is-cardinal': tick.cardinal }"
                :x1="tick.x1"
                :y1="tick.y1"
                :x2="tick.x2"
                :y2="tick.y2"
              />
            </svg>

            <!-- 方位角数字保持清晰正向，不随 SVG 缩放变形 -->
            <span class="astro-deg is-n" aria-hidden="true">0°</span>
            <span class="astro-deg is-e" aria-hidden="true">90°</span>
            <span class="astro-deg is-s" aria-hidden="true">180°</span>
            <span class="astro-deg is-w" aria-hidden="true">270°</span>

            <!-- Preview from the current location to the selected destination. -->
            <svg
              v-if="routeArc"
              :key="hoveredTarget?.navId"
              class="route-overlay"
              :style="{ '--target-color': routeArc.toColor, '--target-accent': targetAccent }"
              :viewBox="`0 0 ${routeArc.w} ${routeArc.h}`"
              aria-hidden="true"
            >
              <defs>
                <linearGradient
                  id="map-route-grad"
                  gradientUnits="userSpaceOnUse"
                  :x1="routeArc.x1"
                  :y1="routeArc.y1"
                  :x2="routeArc.x2"
                  :y2="routeArc.y2"
                >
                  <stop offset="0%" :stop-color="routeArc.fromColor" stop-opacity="0.72" />
                  <stop offset="100%" :stop-color="routeArc.toColor" stop-opacity="0.96" />
                </linearGradient>
              </defs>
              <path class="route-glow" :d="routePath" stroke="url(#map-route-grad)" />
              <path class="route-dash" :d="routePath" stroke="url(#map-route-grad)" />
              <g class="route-pulse">
                <animateMotion :path="routePath" dur="850ms" rotate="auto" fill="freeze" />
                <path d="M -17 0 L 0 -1.2 L 0 1.2 Z" />
                <circle r="2.2" />
              </g>
              <g :transform="`translate(${routeArc.x2} ${routeArc.y2}) scale(${routeArc.targetScale})`">
                <g class="route-target">
                  <path
                    class="route-target-brackets"
                    d="M -21 -8 V -14 H -13 M 13 -14 H 21 V -8 M 21 8 V 14 H 13 M -13 14 H -21 V 8"
                  />
                  <polygon class="route-target-marker" points="0,-28 -5.5,-19 5.5,-19" />
                </g>
              </g>
            </svg>

            <!-- 太阳 Sol -->
            <div class="orbit-body orbit-sun" style="--disc: clamp(18px, 2.5vw, 26px); --ring-order: 0">
              <span class="map-object">
                <span class="map-disc" aria-hidden="true" />
                <span class="map-label">Sol</span>
              </span>
            </div>

            <!-- 水星 -->
            <div
              class="orbit is-minor is-mercury"
              style="--orbit: 8.2; --ring-order: 1; --body-color: #b7a798; --disc: 5.5px"
              data-phase="192"
              data-period="22"
            >
              <div class="orbit-body">
                <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Mercury</span></span>
              </div>
            </div>

            <!-- 金星 -->
            <div
              class="orbit is-minor is-venus"
              style="--orbit: 11.4; --ring-order: 2; --body-color: #dcb77f; --disc: 7px"
              data-phase="38"
              data-period="32"
            >
              <div class="orbit-body">
                <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Venus</span></span>
              </div>
            </div>

            <!-- 地球 + 月球卫星 -->
            <div
              class="orbit is-major is-earth"
              :class="{ 'is-highlighted': hoveredTarget?.orbitKey === 'earth' }"
              style="--orbit: 17; --ring-order: 3; --body-color: #67cbff; --disc: 15px"
              data-phase="204"
              data-period="46"
            >
              <div class="orbit-body">
                <span
                  class="moon-track"
                  :class="{ 'is-highlighted': hoveredTarget?.navId === 'moon' }"
                  aria-hidden="true"
                />
                <button
                  class="map-object"
                  :class="{ 'is-hovered': hoveredTarget?.navId === 'earth' }"
                  type="button"
                  data-nav-id="earth"
                  aria-label="Earth · Home"
                  :aria-current="isCurrentLocation('earth') ? 'location' : undefined"
                  @click="go(WORLDS.earth.route, earthHoverPayload)"
                  @mouseenter="setHover(earthHoverPayload)"
                  @mouseleave="clearHover('earth')"
                  @focus="setHover(earthHoverPayload)"
                  @blur="clearHover('earth')"
                >
                  <span class="map-disc" aria-hidden="true" />
                  <span class="map-label">Earth<span class="map-role">Home</span></span>
                </button>
                <div class="orbit-body orbit-moon" style="--body-color: #dce6f4; --disc: 6px">
                  <button
                    class="map-object"
                    :class="{ 'is-hovered': hoveredTarget?.navId === 'moon' }"
                    type="button"
                    data-nav-id="moon"
                    aria-label="Luna · Lab"
                    :aria-current="isCurrentLocation('moon') ? 'location' : undefined"
                    @click="go(WORLDS.moon.route, moonHoverPayload)"
                    @mouseenter="setHover(moonHoverPayload)"
                    @mouseleave="clearHover('moon')"
                    @focus="setHover(moonHoverPayload)"
                    @blur="clearHover('moon')"
                  >
                    <span class="map-disc" aria-hidden="true" />
                    <span class="map-label">Luna · Lab</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- 火星 + 3 颗精选笔记卫星 -->
            <div
              class="orbit is-major is-mars"
              :class="{ 'is-highlighted': hoveredTarget?.orbitKey === 'mars' }"
              style="--orbit: 28.6; --ring-order: 4; --body-color: #ff9176; --disc: 13.5px"
              data-phase="344"
              data-period="62"
            >
              <div class="orbit-body">
                <span
                  class="mars-sat-track"
                  :class="{ 'is-highlighted': hoveredTarget?.orbitKey === 'mars' && hoveredTarget?.isSatellite }"
                  aria-hidden="true"
                />
                <button
                  class="map-object"
                  :class="{ 'is-hovered': hoveredTarget?.navId === 'mars' }"
                  type="button"
                  data-nav-id="mars"
                  aria-label="Mars · Obsidian Notes"
                  :aria-current="isCurrentLocation('mars') ? 'location' : undefined"
                  @click="go(WORLDS.mars.route, marsHoverPayload)"
                  @mouseenter="setHover(marsHoverPayload)"
                  @mouseleave="clearHover('mars')"
                  @focus="setHover(marsHoverPayload)"
                  @blur="clearHover('mars')"
                >
                  <span class="map-disc" aria-hidden="true" />
                  <span class="map-label">Mars<span class="map-role">Notes</span></span>
                </button>

                <div
                  v-for="note in FEATURED_NOTES"
                  :key="note.slug"
                  class="orbit-body orbit-note"
                  :data-pos="note.satPos"
                  :data-sat-angle="note.satAngle"
                  style="--body-color: #ffd6b5; --disc: 5.5px"
                >
                  <button
                    class="map-object"
                    :class="{ 'is-hovered': hoveredTarget?.navId === `note:${note.slug}` }"
                    type="button"
                    :data-nav-id="`note:${note.slug}`"
                    :aria-label="`Featured Note Satellite: ${note.title}`"
                    :aria-current="isCurrentLocation('mars', note.slug) ? 'location' : undefined"
                    @click="go(`/mars/${note.slug}`, makeNoteHoverPayload(note))"
                    @mouseenter="setHover(makeNoteHoverPayload(note))"
                    @mouseleave="clearHover(`note:${note.slug}`)"
                    @focus="setHover(makeNoteHoverPayload(note))"
                    @blur="clearHover(`note:${note.slug}`)"
                  >
                    <span class="map-disc" aria-hidden="true" />
                    <span class="map-label is-cn">{{ note.shortLabel }}</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- 木星 -->
            <div
              class="orbit is-minor is-jupiter"
              style="--orbit: 36.8; --ring-order: 5; --body-color: #d8a67d; --disc: 12px"
              data-phase="248"
              data-period="82"
            >
              <div class="orbit-body">
                <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Jupiter</span></span>
              </div>
            </div>

            <!-- 土星 -->
            <div
              class="orbit is-major is-planned is-saturn"
              :class="{ 'is-highlighted': hoveredTarget?.orbitKey === 'saturn' }"
              style="--orbit: 40; --ring-order: 6; --body-color: #e8d29a; --disc: 13.5px"
              data-phase="112"
              data-period="106"
            >
              <div class="orbit-body">
                <button
                  class="map-object"
                  :class="{ 'is-hovered': hoveredTarget?.navId === 'saturn' }"
                  type="button"
                  data-nav-id="saturn"
                  aria-label="Saturn · Token Telemetry"
                  :aria-current="isCurrentLocation('saturn') ? 'location' : undefined"
                  @click="go(WORLDS.saturn.route, saturnHoverPayload)"
                  @mouseenter="setHover(saturnHoverPayload)"
                  @mouseleave="clearHover('saturn')"
                  @focus="setHover(saturnHoverPayload)"
                  @blur="clearHover('saturn')"
                >
                  <span class="map-disc" aria-hidden="true" />
                  <span class="map-label">Saturn<span class="map-role">Tokens</span></span>
                </button>
              </div>
            </div>

            <!-- 天王星 -->
            <div
              class="orbit is-major is-uranus"
              :class="{ 'is-highlighted': hoveredTarget?.orbitKey === 'uranus' }"
              style="--orbit: 42.8; --ring-order: 7; --body-color: #9cd8db; --disc: 10.5px"
              data-phase="26"
              data-period="132"
            >
              <div class="orbit-body">
                <button
                  class="map-object"
                  :class="{ 'is-hovered': hoveredTarget?.navId === 'uranus' }"
                  type="button"
                  data-nav-id="uranus"
                  aria-label="Uranus · About"
                  :aria-current="isCurrentLocation('uranus') ? 'location' : undefined"
                  @click="go(WORLDS.uranus.route, uranusHoverPayload)"
                  @mouseenter="setHover(uranusHoverPayload)"
                  @mouseleave="clearHover('uranus')"
                  @focus="setHover(uranusHoverPayload)"
                  @blur="clearHover('uranus')"
                >
                  <span class="map-disc" aria-hidden="true" />
                  <span class="map-label">Uranus<span class="map-role">About</span></span>
                </button>
              </div>
            </div>

            <!-- 海王星 -->
            <div
              class="orbit is-minor is-neptune"
              style="--orbit: 44.9; --ring-order: 8; --body-color: #6e8ee2; --disc: 7.5px"
              data-phase="286"
              data-period="164"
            >
              <div class="orbit-body">
                <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Neptune</span></span>
              </div>
            </div>
          </div>

          <!-- 左下角真实天文符号微图例 -->
          <div class="astro-legend" aria-hidden="true">
            <span><i class="glyph is-sol">☉</i>Sol · Center</span>
            <span><i class="glyph is-earth">♁</i>Earth · Home</span>
            <span><i class="glyph is-mars">♂</i>Mars · Notes</span>
            <span><i class="glyph is-arc">┄</i>Transfer arc</span>
          </div>
        </section>

        <!-- 右侧：观测站目的地目录（与左侧星盘双向实时联动） -->
        <aside
          class="atlas-sidebar"
          aria-label="Celestial Directory"
          @pointerleave="clearHover()"
          @focusin="focusPaused = true"
          @focusout="focusPaused = false"
        >
          <p class="sidebar-kicker">DESTINATIONS</p>

          <!-- Earth + 分叉卫星 Luna -->
          <div class="dir-group">
            <button
              type="button"
              class="dir-card"
              :class="{
                'is-current': isCurrentLocation('earth'),
                'is-active': hoveredTarget?.navId === 'earth',
              }"
              style="--item-accent: #74ceff"
              @click="go(WORLDS.earth.route, earthHoverPayload)"
              @mouseenter="setHover(earthHoverPayload)"
              @mouseleave="clearHover('earth')"
              @focus="setHover(earthHoverPayload)"
              @blur="clearHover('earth')"
            >
              <span class="dir-orb is-earth-orb" aria-hidden="true" />
              <span class="dir-text">
                <span class="dir-title-row">
                  <span class="dir-name">Earth</span>
                  <span class="dir-au">{{ earthHoverPayload.metric }}</span>
                </span>
                <span class="dir-sub">Home · Live Observatory</span>
              </span>
              <span v-if="isCurrentLocation('earth')" class="dir-badge">Here</span>
              <span v-else class="dir-arrow" aria-hidden="true">→</span>
            </button>

            <button
              type="button"
              class="dir-branch"
              :class="{
                'is-current': isCurrentLocation('moon'),
                'is-active': hoveredTarget?.navId === 'moon',
              }"
              style="--item-accent: #dce6f4"
              @click="go(WORLDS.moon.route, moonHoverPayload)"
              @mouseenter="setHover(moonHoverPayload)"
              @mouseleave="clearHover('moon')"
              @focus="setHover(moonHoverPayload)"
              @blur="clearHover('moon')"
            >
              <span class="dir-sat-dot" aria-hidden="true" />
              <span class="dir-text">
                <span class="dir-title-row">
                  <span class="dir-name">Luna · Lab</span>
                  <span class="dir-au">Satellite</span>
                </span>
                <span class="dir-sub">Projects &amp; Experiments</span>
              </span>
              <span v-if="isCurrentLocation('moon')" class="dir-badge">Here</span>
              <span v-else class="dir-arrow" aria-hidden="true">→</span>
            </button>
          </div>

          <!-- Mars + 3 颗中文笔记卫星 -->
          <div
            class="dir-group is-mars-group"
            :class="{
              'is-highlighted': hoveredTarget?.orbitKey === 'mars' || currentWorld === 'mars',
            }"
          >
            <button
              type="button"
              class="dir-card"
              :class="{
                'is-current': isCurrentLocation('mars'),
                'is-active': hoveredTarget?.navId === 'mars',
              }"
              style="--item-accent: #ff967b"
              @click="go(WORLDS.mars.route, marsHoverPayload)"
              @mouseenter="setHover(marsHoverPayload)"
              @mouseleave="clearHover('mars')"
              @focus="setHover(marsHoverPayload)"
              @blur="clearHover('mars')"
            >
              <span class="dir-orb is-mars-orb" aria-hidden="true" />
              <span class="dir-text">
                <span class="dir-title-row">
                  <span class="dir-name">Mars</span>
                  <span class="dir-au">{{ marsHoverPayload.metric }}</span>
                </span>
                <span class="dir-sub">Obsidian Notes</span>
              </span>
              <span v-if="isCurrentLocation('mars')" class="dir-badge">Here</span>
              <span v-else class="dir-arrow" aria-hidden="true">→</span>
            </button>

            <div class="dir-notes" role="list" aria-label="Featured Mars Note Satellites">
              <button
                v-for="note in FEATURED_NOTES"
                :key="note.slug"
                type="button"
                class="dir-note-item"
                :class="{
                  'is-current': isCurrentLocation('mars', note.slug),
                  'is-active': hoveredTarget?.navId === `note:${note.slug}`,
                }"
                @click="go(`/mars/${note.slug}`, makeNoteHoverPayload(note))"
                @mouseenter="setHover(makeNoteHoverPayload(note))"
                @mouseleave="clearHover(`note:${note.slug}`)"
                @focus="setHover(makeNoteHoverPayload(note))"
                @blur="clearHover(`note:${note.slug}`)"
              >
                <i class="note-pip" aria-hidden="true" />
                <span class="note-title">{{ note.title }}</span>
              </button>
            </div>
          </div>

          <!-- Saturn -->
          <div class="dir-group">
            <button
              type="button"
              class="dir-card is-planned-card"
              :class="{
                'is-current': isCurrentLocation('saturn'),
                'is-active': hoveredTarget?.navId === 'saturn',
              }"
              style="--item-accent: #ebd59b"
              @click="go(WORLDS.saturn.route, saturnHoverPayload)"
              @mouseenter="setHover(saturnHoverPayload)"
              @mouseleave="clearHover('saturn')"
              @focus="setHover(saturnHoverPayload)"
              @blur="clearHover('saturn')"
            >
              <span class="dir-orb is-saturn-orb" aria-hidden="true" />
              <span class="dir-text">
                <span class="dir-title-row">
                  <span class="dir-name">Saturn</span>
                  <span class="dir-au">{{ saturnHoverPayload.metric }}</span>
                </span>
                <span class="dir-sub">AI Token Telemetry</span>
              </span>
              <span v-if="isCurrentLocation('saturn')" class="dir-badge">Here</span>
              <span v-else class="dir-arrow" aria-hidden="true">→</span>
            </button>
          </div>
          <div class="dir-group">
            <button
              type="button"
              class="dir-card is-uranus-card"
              :class="{ 'is-current': isCurrentLocation('uranus'), 'is-active': hoveredTarget?.navId === 'uranus' }"
              :style="{ '--item-accent': WORLD_COLORS.uranus }"
              @click="go(WORLDS.uranus.route, uranusHoverPayload)"
              @mouseenter="setHover(uranusHoverPayload)"
              @mouseleave="clearHover('uranus')"
              @focus="setHover(uranusHoverPayload)"
              @blur="clearHover('uranus')"
            >
              <span class="dir-orb is-uranus-orb" aria-hidden="true" />
              <span class="dir-text">
                <span class="dir-title-row">
                  <span class="dir-name">Uranus</span>
                  <span class="dir-au">{{ uranusHoverPayload.metric }}</span>
                </span>
                <span class="dir-sub">{{ uranusHoverPayload.summary }}</span>
              </span>
              <span v-if="isCurrentLocation('uranus')" class="dir-badge">Here</span>
              <span v-else class="dir-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        </aside>
      </div>

      <!-- 固定高度精密历元底栏（严格零像素跳动） -->
      <footer class="map-footer">
        <div v-if="hoveredTarget" class="map-brief" :style="{ '--brief-color': hoveredTarget.color }">
          <i class="brief-dot" aria-hidden="true" />
          <span v-if="hoveredTarget.navId === currentNavId" class="brief-name">{{ hoveredTarget.label }}</span>
          <span v-else class="brief-course">
            {{ currentLocationLabel }}
            <span class="brief-course-arrow">→</span>
            {{ hoveredTarget.label }}
          </span>
          <span class="brief-metric">
            {{ hoveredTarget.metric }}<template v-if="!hoveredTarget.isSatellite"> from Sol</template>
          </span>
          <span class="brief-sep" aria-hidden="true">—</span>
          <span class="brief-summary" :class="{ 'is-cn': hoveredTarget.isChineseSummary }">
            {{ hoveredTarget.summary }}
          </span>
          <span v-if="hoveredTarget.navId === currentNavId" class="brief-tag">Current</span>
          <span v-else class="brief-tag is-action">{{ launchPath ? 'Launching' : 'Click to launch →' }}</span>
        </div>

        <div v-else class="map-idle-status">
          <i class="idle-dots" aria-hidden="true"><b /><b /><b /></i>
          <span class="idle-desktop">Hover any orbit or directory node to preview trajectory · Press M or Esc to close</span>
          <span class="idle-mobile">Tap any world or note satellite to launch</span>
        </div>

        <span class="map-epoch">EPOCH J2000.0 · AU SCALE</span>
      </footer>
    </div>
    <div class="tv-shutdown-beam" aria-hidden="true" />
  </dialog>
</template>

<style scoped>
.star-map {
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: clamp(10px, 2.2vw, 26px);
  border: 0;
  background: transparent;
  color: var(--text-primary);
  overflow: hidden;
}

.star-map[open] {
  display: grid;
  place-items: center;
}

.star-map[data-phase="closing"] {
  pointer-events: none;
}

.star-map::backdrop {
  background: radial-gradient(circle at 50% 50%, rgba(6, 12, 24, 0.22), rgba(2, 5, 11, 0.58) 74%);
  opacity: 0;
  transition: opacity 320ms ease;
}

.star-map[data-phase="open"]::backdrop {
  opacity: 1;
}

.star-map[data-phase="closing"]::backdrop {
  opacity: 0;
  transition: opacity 320ms ease calc(40ms + var(--crt-delay, 0ms));
}

/* 透出背景星空的导航玻璃（折光与边框色温轻随当前星球 --accent） */
.map-panel {
  grid-area: 1 / 1;
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(1120px, 100%);
  max-height: calc(100svh - 24px);
  border-radius: 26px;
  border: 1px solid color-mix(in srgb, color-mix(in srgb, #ffffff 35%, var(--accent)) 30%, transparent);
  background:
    radial-gradient(
      190px 32px at 2% 0%,
      color-mix(in srgb, color-mix(in srgb, #ffffff 55%, var(--accent)) 30%, transparent),
      transparent
    ),
    radial-gradient(
      ellipse at 0% 0%,
      color-mix(in srgb, var(--accent) 18%, transparent),
      transparent 42%
    ),
    linear-gradient(150deg, rgba(12, 24, 43, 0.48), rgba(5, 12, 24, 0.26) 52%, rgba(7, 14, 28, 0.5));
  -webkit-backdrop-filter: blur(1px) saturate(120%);
  backdrop-filter: blur(1px) saturate(120%);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, color-mix(in srgb, #ffffff 68%, var(--accent)) 35%, transparent),
    inset 0 -1px 0 color-mix(in srgb, var(--accent) 15%, transparent),
    0 30px 88px rgba(2, 5, 13, 0.66),
    0 0 1px color-mix(in srgb, color-mix(in srgb, #ffffff 50%, var(--accent)) 24%, transparent);
  overflow: hidden;
  isolation: isolate;
  transform-origin: 50% 50%;

  opacity: 0;
  transform: scale(0.93);
  clip-path: circle(0% at 50% 50%);
}

.star-map[data-phase="opening"] .map-panel {
  animation: none;
  transition: none;
}

.star-map[data-phase="open"] .map-panel {
  opacity: 1;
  transform: scale(1);
  clip-path: circle(86% at 50% 50%);
  transition:
    clip-path 450ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 450ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 250ms ease;
}

/* 电视开关式关闭：整块星盘先从上下压合成水平亮线，再从左右收束成中央星点熄灭 */
.star-map[data-phase="closing"] .map-panel {
  clip-path: none;
  transition: none;
  will-change: transform, opacity, filter;
  animation: map-tv-shutdown 350ms linear var(--crt-delay, 0ms) both;
}

@keyframes map-tv-shutdown {
  0% {
    opacity: 1;
    transform: scale3d(1, 1, 1);
    filter: brightness(1);
    animation-timing-function: cubic-bezier(0.55, 0.04, 0.84, 0.28);
  }
  54% {
    opacity: 1;
    transform: scale3d(1.03, 0.008, 1);
    filter: brightness(2.05);
    animation-timing-function: cubic-bezier(0.42, 0, 0.78, 0.24);
  }
  72% {
    opacity: 0.94;
    transform: scale3d(0.46, 0.006, 1);
    filter: brightness(2.35);
    animation-timing-function: cubic-bezier(0.4, 0, 0.85, 0.25);
  }
  92% {
    opacity: 0.65;
    transform: scale3d(0.014, 0.006, 1);
    filter: brightness(2.6);
  }
  100% {
    opacity: 0;
    transform: scale3d(0, 0, 1);
    filter: brightness(1);
  }
}

/* 与面板同中心叠加的独立荧光扫描细线（::before）与正圆中央星点（::after），互不挤压 */
.tv-shutdown-beam {
  grid-area: 1 / 1;
  position: relative;
  z-index: 10;
  width: min(1120px, 100%);
  height: 2px;
  pointer-events: none;
}

.tv-shutdown-beam::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 999px;
  opacity: 0;
  transform: scaleX(1);
  background: linear-gradient(
    90deg,
    transparent 0%,
    color-mix(in srgb, var(--shutdown-accent, var(--accent)) 82%, #ffffff) 12%,
    #ffffff 50%,
    color-mix(in srgb, var(--shutdown-accent, var(--accent)) 82%, #ffffff) 88%,
    transparent 100%
  );
  box-shadow:
    0 0 10px rgba(255, 255, 255, 0.78),
    0 0 22px color-mix(in srgb, var(--shutdown-accent, var(--accent)) 85%, transparent),
    0 0 44px color-mix(in srgb, var(--shutdown-accent, var(--accent)) 45%, transparent);
}

.tv-shutdown-beam::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.2);
  background: radial-gradient(
    circle,
    #ffffff 0%,
    color-mix(in srgb, var(--shutdown-accent, var(--accent)) 85%, #ffffff) 32%,
    color-mix(in srgb, var(--shutdown-accent, var(--accent)) 40%, transparent) 62%,
    transparent 78%
  );
}

.star-map[data-phase="closing"] .tv-shutdown-beam::before {
  animation: tv-beam-line 350ms linear var(--crt-delay, 0ms) both;
}

.star-map[data-phase="closing"] .tv-shutdown-beam::after {
  animation: tv-beam-spark 350ms linear var(--crt-delay, 0ms) both;
}

@keyframes tv-beam-line {
  0%, 38% {
    opacity: 0;
    transform: scaleX(1.02);
  }
  52% {
    opacity: 0.98;
    transform: scaleX(1.03);
    animation-timing-function: cubic-bezier(0.45, 0.02, 0.78, 0.24);
  }
  62% {
    opacity: 1;
    transform: scaleX(0.92);
    animation-timing-function: cubic-bezier(0.32, 0, 0.75, 0.2);
  }
  88% {
    opacity: 0.92;
    transform: scaleX(0.012);
  }
  100% {
    opacity: 0;
    transform: scaleX(0);
  }
}

@keyframes tv-beam-spark {
  0%, 74% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.25);
  }
  86% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1.15);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0);
  }
}

/* 细腻磨砂亚克力微粒 */
.panel-grain {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0.035;
  mix-blend-mode: overlay;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.88' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}

/* 随鼠标游走的极轻玻璃光学边缘高光（使用遮罩仅沿 1px 边发光） */
.panel-border-sheen {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 280ms ease;
  background: radial-gradient(
    260px circle at var(--sheen-x, 50%) var(--sheen-y, 0%),
    rgba(230, 245, 255, 0.52),
    color-mix(in srgb, var(--accent) 26%, transparent) 42%,
    transparent 74%
  );
  -webkit-mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  mask-composite: exclude;
  z-index: 5;
}

.map-panel.has-sheen .panel-border-sheen {
  opacity: 1;
}

/* 顶栏 */
.map-header {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 24px;
  padding: clamp(16px, 2.2vw, 24px) clamp(18px, 2.6vw, 32px) clamp(12px, 1.5vw, 16px);
  border-bottom: 1px solid rgba(176, 206, 240, 0.11);
  opacity: 0;
  transform: translateY(6px);
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .map-header {
  opacity: 1;
  transform: translateY(0);
  transition: opacity 320ms ease 170ms, transform 360ms cubic-bezier(0.22, 1, 0.36, 1) 170ms;
}

.map-eyebrow {
  margin: 0 0 3px;
  font: 10.5px/1.2 var(--mono);
  letter-spacing: 0.16em;
  color: var(--accent);
  opacity: 0.8;
}

h2 {
  margin: 0;
  font: 400 clamp(25px, 3vw, 35px)/1.08 var(--font-display);
  letter-spacing: 0.04em;
}

.map-subtitle {
  margin: 4px 0 0;
  font: italic 13px/1.35 var(--font-ui);
  color: var(--text-muted);
}

.map-close {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
  min-height: 34px;
  padding: 5px 13px;
  border: 1px solid #96b2d43f;
  border-radius: 999px;
  background: rgba(8, 15, 28, 0.5);
  font: 400 13px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  color: #dce7f5;
  transition: border-color 180ms ease, color 180ms ease, background-color 180ms ease;
}

.map-close:hover {
  border-color: var(--accent);
  background: rgba(16, 28, 48, 0.76);
  color: #fff;
}

.close-x {
  font-size: 15px;
  line-height: 1;
  opacity: 0.72;
}

.map-close kbd {
  padding: 1px 5px;
  border: 1px solid #8ea6c74a;
  border-radius: 4px;
  font: 10px/1.25 var(--mono);
  color: var(--text-muted);
}

/* 主体双栏：左精密星盘 + 右观测站目录 */
.map-body {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 292px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
}

.orrery-pane {
  position: relative;
  display: grid;
  place-items: center;
  padding: clamp(10px, 1.5vw, 18px) clamp(14px, 2vw, 24px) clamp(26px, 2.8vw, 34px);
  min-width: 0;
}

.solar-system {
  position: relative;
  width: 100%;
  max-width: 740px;
  aspect-ratio: 1.6;
  min-height: 290px;
  max-height: 58svh;
}

/* 360° 天文刻度 SVG 层 */
.astrolabe-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 0;
  opacity: 0;
  transform: scale(0.86);
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .astrolabe-svg {
  opacity: 1;
  transform: scale(1);
  transition:
    opacity 460ms ease 180ms,
    transform 520ms cubic-bezier(0.22, 1, 0.36, 1) 180ms;
}

.astro-axis {
  stroke: rgba(180, 212, 248, 0.08);
  stroke-width: 1;
}

.astro-ring-outer {
  fill: none;
  stroke: rgba(190, 220, 255, 0.17);
  stroke-width: 1;
}

.astro-ring-inner {
  fill: none;
  stroke: rgba(175, 208, 245, 0.08);
  stroke-width: 0.85;
}

.astro-tick {
  stroke: rgba(185, 215, 250, 0.22);
  stroke-width: 0.9;
}

.astro-tick.is-major {
  stroke: rgba(205, 228, 255, 0.38);
  stroke-width: 1.05;
}

.astro-tick.is-cardinal {
  stroke: color-mix(in srgb, var(--accent) 62%, #ffffff 24%);
  stroke-width: 1.25;
}

/* 方位角微标 */
.astro-deg {
  position: absolute;
  font: 10px/1 var(--mono);
  letter-spacing: 0.08em;
  color: rgba(184, 206, 232, 0.44);
  pointer-events: none;
  opacity: 0;
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .astro-deg {
  opacity: 1;
  transition: opacity 360ms ease 290ms;
}

.astro-deg.is-n {
  top: -1px;
  left: 50%;
  transform: translateX(-50%);
}

.astro-deg.is-s {
  bottom: -2px;
  left: 50%;
  transform: translateX(-50%);
}

.astro-deg.is-e {
  right: -2px;
  top: 50%;
  transform: translateY(-50%);
}

.astro-deg.is-w {
  left: -4px;
  top: 50%;
  transform: translateY(-50%);
}

/* 实时转移航线 SVG */
.route-overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 2;
  overflow: visible;
}

.route-glow,
.route-dash {
  fill: none;
  stroke-linecap: round;
}

.route-glow {
  stroke-width: 4.5;
  opacity: 0.16;
}

.route-dash {
  stroke-width: 1.35;
  stroke-dasharray: 4.5 5.5;
}

.route-pulse {
  fill: #fff4e8;
  filter: drop-shadow(0 0 4px var(--target-color));
  animation: route-pulse-fade 850ms linear both;
}

.route-pulse path {
  fill: var(--target-color);
  opacity: 0.65;
}

.route-target {
  color: var(--target-color);
  filter: drop-shadow(0 0 3px color-mix(in srgb, currentColor 60%, transparent));
  animation: route-target-lock 230ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.route-target-brackets {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.35;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.route-target-marker {
  fill: color-mix(in srgb, var(--target-accent, var(--accent)) 82%, #eef6ff);
}

.star-map[data-launching] .route-target {
  color: #fff0e4;
  filter: drop-shadow(0 0 7px var(--target-color));
}

@keyframes route-pulse-fade {
  0%, 100% { opacity: 0; }
  13%, 83% { opacity: 1; }
}

@keyframes route-target-lock {
  from {
    opacity: 0;
    transform: scale(1.36);
  }
}

/* 轨道环与涟漪绽放 */
.orbit {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.orbit::before,
.moon-track,
.mars-sat-track {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  pointer-events: none;
}

.orbit::before {
  content: "";
  width: calc(var(--orbit) * 2%);
  height: calc(var(--orbit) * 2%);
  border: 1px solid #96b2d822;
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.72);
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .orbit::before {
  opacity: 1;
  transform: translate(-50%, -50%) scale(1);
  transition:
    transform 460ms cubic-bezier(0.22, 1, 0.36, 1) calc(70ms + var(--ring-order, 1) * 32ms),
    opacity 340ms ease calc(70ms + var(--ring-order, 1) * 32ms),
    border-color 200ms ease,
    box-shadow 200ms ease;
}

.orbit.is-major::before {
  border-color: #a9c4e654;
}

.orbit.is-planned::before {
  border-color: #a9c4e63b;
  border-style: dashed;
}

.solar-system.has-hover .orbit::before {
  transition: opacity 180ms ease, border-color 180ms ease, box-shadow 180ms ease;
}

.solar-system.has-hover .orbit:not(.is-highlighted)::before {
  opacity: 0.34;
}

.orbit.is-highlighted::before {
  border-color: color-mix(in srgb, var(--body-color) 80%, #ffffff 18%);
  box-shadow:
    0 0 18px color-mix(in srgb, var(--body-color) 30%, transparent),
    inset 0 0 14px color-mix(in srgb, var(--body-color) 14%, transparent);
}

.moon-track {
  width: calc(var(--moon-rx, 22px) * 2);
  height: calc(var(--moon-ry, 14px) * 2);
  border: 1px solid #a8d9ff55;
  transition: border-color 200ms ease, box-shadow 200ms ease;
}

.moon-track.is-highlighted {
  border-color: #dce6f4cc;
  box-shadow: 0 0 10px #a8d9ff55;
}

.mars-sat-track {
  width: calc(var(--sat-rx, 41px) * 2);
  height: calc(var(--sat-ry, 26px) * 2);
  border: 1px dashed #ffc0a766;
  transform: translate(-50%, -50%) rotate(-10deg);
  transition: border-color 200ms ease, box-shadow 200ms ease;
}

.mars-sat-track.is-highlighted {
  border-color: #ffd6b5dd;
  box-shadow: 0 0 12px #ffb99755;
}

.orbit-body {
  --body-reveal-delay: calc(105ms + var(--ring-order, 0) * 32ms);
  position: absolute;
  top: 50%;
  left: 50%;
  width: 0;
  height: 0;
  z-index: 1;
  opacity: 0;
  will-change: transform;
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .orbit-body {
  opacity: 1;
  transition: opacity 300ms ease var(--body-reveal-delay);
}

.orbit.is-major {
  z-index: 3;
}

.orbit.is-minor {
  z-index: 1;
}

.orbit-sun {
  --body-reveal-delay: 35ms;
  top: 50%;
  left: 50%;
  z-index: 2;
}

.orbit-moon,
.orbit-note {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 4;
}

.map-object {
  position: absolute;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  min-height: 42px;
  padding: 0;
  transform: translate3d(-50%, -50%, 0);
  border-radius: 50%;
  color: #edf4ff;
  text-align: center;
}

button.map-object {
  pointer-events: auto;
}

/* A satellite's hit area must leave its parent planet's center reachable. */
:is(.orbit-moon, .orbit-note) button.map-object {
  width: 20px;
  height: 20px;
  min-height: 20px;
}

:is(.orbit-moon, .orbit-note) .map-label {
  pointer-events: none;
}

/* 微缩 3D 立体着色行星球体 */
.map-disc {
  position: relative;
  width: var(--disc, 9px);
  height: var(--disc, 9px);
  border-radius: 50%;
  background: radial-gradient(circle at 32% 30%, #ffffff99, var(--body-color, #d3d9e4) 48%, #09111f 100%);
  scale: 0.62;
  transition:
    scale 400ms cubic-bezier(0.22, 1, 0.36, 1) var(--body-reveal-delay),
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 200ms ease;
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .map-disc {
  scale: 1;
}

.orbit-sun .map-disc {
  background: radial-gradient(circle at 36% 34%, #fff8dc 0%, #ffd982 38%, #f29d38 78%, #b85b12 100%);
  box-shadow:
    0 0 36px rgba(246, 174, 72, 0.55),
    0 0 12px rgba(255, 232, 168, 0.72);
}

.is-earth > .orbit-body > .map-object .map-disc {
  background:
    radial-gradient(circle at 30% 28%, rgba(235, 250, 255, 0.85) 0%, rgba(114, 198, 255, 0.9) 28%, #215a96 64%, #071326 100%);
  box-shadow:
    inset 1.5px 1.5px 3px rgba(190, 236, 255, 0.75),
    0 0 14px rgba(103, 203, 255, 0.56);
}

.orbit-moon .map-disc {
  background: radial-gradient(circle at 34% 32%, #ffffff, #cbd7e6 55%, #374354 100%);
  box-shadow: 0 0 7px rgba(212, 228, 248, 0.45);
}

.is-mars > .orbit-body > .map-object .map-disc {
  background:
    radial-gradient(circle at 30% 28%, #ffd1b5 0%, #eb7a54 36%, #993922 72%, #2b0d09 100%);
  box-shadow:
    inset 1px 1px 3px rgba(255, 212, 184, 0.6),
    0 0 14px rgba(255, 134, 96, 0.54);
}

.is-saturn > .orbit-body > .map-object .map-disc {
  background:
    radial-gradient(circle at 34% 28%, #fff6dc 0%, #e5cb8d 44%, #947b47 78%, #292012 100%);
  box-shadow:
    inset 1px 1px 2px rgba(255, 246, 220, 0.65),
    0 0 13px rgba(232, 210, 154, 0.4);
}

.is-saturn .map-disc::before,
.is-saturn .map-disc::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  border-radius: 50%;
  transform: translate(-50%, -50%) rotate(-18deg);
  pointer-events: none;
}

.is-saturn .map-disc::before {
  width: 31px;
  height: 11px;
  border: 1.5px solid rgba(236, 215, 160, 0.7);
}

.is-saturn .map-disc::after {
  width: 24px;
  height: 8px;
  border: 1px solid rgba(255, 244, 214, 0.42);
}

.is-jupiter .map-disc {
  background: radial-gradient(circle at 32% 30%, #f1d6be, #c78d63 54%, #3c2214 100%);
}

.is-uranus .map-disc {
  background: radial-gradient(circle at 32% 30%, #dcf8fa, #7cc3c8 56%, #18363c 100%);
}

.is-uranus-orb {
  background: radial-gradient(circle at 32% 30%, #d9fcff, #72b9bd 55%, #1b3a44);
  box-shadow: 0 0 8px #9cd8db59;
}

.is-uranus .map-disc::after {
  content: "";
  position: absolute;
  inset: 50% auto auto 50%;
  width: 21px;
  height: 7px;
  border: 1px solid #a1dee1b5;
  border-radius: 50%;
  transform: translate(-50%, -50%) rotate(82deg);
  pointer-events: none;
}

.is-uranus-orb::after {
  content: "";
  position: absolute;
  inset: 50% auto auto 50%;
  width: 17px;
  height: 6px;
  border: 1px solid #a1dee1a6;
  border-radius: 50%;
  transform: translate(-50%, -50%) rotate(82deg);
  pointer-events: none;
}

.is-neptune .map-disc {
  background: radial-gradient(circle at 32% 30%, #b4cbff, #5778d1 56%, #121c42 100%);
}

.is-minor .map-disc {
  opacity: 0.55;
}

.is-minor .map-label {
  opacity: 0.38;
  font-size: 11px;
}

.orbit-sun .map-label {
  opacity: 0.68;
  font-size: 11.5px;
}

/* Current location stays visible while the target reticle moves. */
.map-object[aria-current]::before {
  content: "";
  position: absolute;
  width: calc(var(--disc, 12px) + 9px);
  height: calc(var(--disc, 12px) + 9px);
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--body-color, var(--accent)) 70%, transparent);
  pointer-events: none;
}

button.map-object:hover .map-disc,
button.map-object.is-hovered .map-disc,
button.map-object:focus-visible .map-disc {
  transform: scale(1.2);
}

button.map-object:focus-visible .map-disc {
  outline: 1.5px solid #f0f7ff;
  outline-offset: 4px;
}

.map-label {
  position: absolute;
  top: calc(50% + var(--disc, 9px) / 2 + 6px);
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font: 500 13px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  text-shadow: 0 1px 8px #02050b, 0 0 14px #02050b;
  transition: color 180ms ease;
}

.map-label.is-cn {
  font: 400 11px/1.25 var(--font-article);
}

.map-role {
  display: block;
  font: italic 10.5px/1.2 var(--font-ui);
  color: var(--text-muted);
  letter-spacing: 0.04em;
}

.orbit-moon .map-label {
  top: auto;
  bottom: calc(50% + 9px);
  left: 56%;
  transform: translateX(-25%);
  font: italic 11px/1.2 var(--font-ui);
  color: #cddff4;
}

.orbit-note .map-disc {
  background: radial-gradient(circle at 35% 35%, #fff7ef, #ffcca6 65%, #9c5332 100%);
  box-shadow: 0 0 9px #ffb99777;
}

.orbit-note .map-label {
  color: #ffd9c5;
}

.orbit-note[data-pos="top-left"] .map-label {
  top: auto;
  bottom: 60%;
  left: auto;
  right: 56%;
  transform: none;
}

.orbit-note[data-pos="top-right"] .map-label {
  top: auto;
  bottom: 60%;
  left: 56%;
  transform: none;
}

.orbit-note[data-pos="bottom-right"] .map-label {
  top: 58%;
  left: 56%;
  transform: none;
}

button.map-object:hover .map-label,
button.map-object.is-hovered .map-label {
  color: #fff;
}

/* 左下角天文符号微图例 */
.astro-legend {
  position: absolute;
  left: clamp(16px, 2vw, 26px);
  bottom: 8px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  font: 11px/1.2 var(--font-ui);
  color: rgba(164, 184, 210, 0.72);
  opacity: 0;
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .astro-legend {
  opacity: 1;
  transition: opacity 320ms ease 260ms;
}

.astro-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.glyph {
  font-style: normal;
  font-size: 12px;
  line-height: 1;
}

.glyph.is-sol { color: #ffd982; }
.glyph.is-earth { color: #74ceff; }
.glyph.is-mars { color: #ff967b; }
.glyph.is-arc { color: #9db8d9; }

/* 右侧观测站目的地目录 */
.atlas-sidebar {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  padding: 16px 20px;
  border-left: 1px solid rgba(176, 206, 240, 0.11);
  background: linear-gradient(180deg, rgba(10, 18, 34, 0.24), rgba(6, 10, 20, 0.34));
  opacity: 0;
  transform: translateX(8px);
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .atlas-sidebar {
  opacity: 1;
  transform: translateX(0);
  transition: opacity 340ms ease 210ms, transform 380ms cubic-bezier(0.22, 1, 0.36, 1) 210ms;
}

.sidebar-kicker {
  margin: 0 0 2px 4px;
  font: 10px/1.2 var(--mono);
  letter-spacing: 0.16em;
  color: var(--text-subtle);
}

.dir-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dir-group.is-mars-group {
  padding: 6px;
  margin: 0 -6px;
  border-radius: 14px;
  border: 1px solid rgba(255, 168, 136, 0.12);
  background: rgba(255, 152, 120, 0.035);
  transition: border-color 200ms ease, background-color 200ms ease;
}

.dir-group.is-mars-group.is-highlighted {
  border-color: rgba(255, 168, 136, 0.32);
  background: rgba(255, 152, 120, 0.075);
}

.dir-card,
.dir-branch {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  transition:
    background-color 180ms ease,
    border-color 180ms ease,
    color 180ms ease,
    box-shadow 180ms ease;
}

.dir-card:hover,
.dir-card.is-active,
.dir-card:focus-visible,
.dir-branch:hover,
.dir-branch.is-active,
.dir-branch:focus-visible {
  background: rgba(188, 218, 255, 0.075);
  border-color: color-mix(in srgb, var(--item-accent, var(--accent)) 36%, transparent);
  color: #fff;
}

.dir-card.is-current,
.dir-branch.is-current {
  background: rgba(168, 217, 255, 0.055);
}

.dir-branch {
  position: relative;
  width: calc(100% - 18px);
  margin-left: 18px;
  padding: 6px 10px;
}

.dir-branch::before {
  content: "";
  position: absolute;
  left: -10px;
  top: -10px;
  width: 9px;
  height: 28px;
  border-left: 1px dashed rgba(168, 217, 255, 0.36);
  border-bottom: 1px dashed rgba(168, 217, 255, 0.36);
  border-bottom-left-radius: 5px;
  pointer-events: none;
}

.dir-orb {
  position: relative;
  flex-shrink: 0;
  width: 11px;
  height: 11px;
  border-radius: 50%;
}

.is-earth-orb {
  background: radial-gradient(circle at 30% 30%, #dff7ff, #54b9f2 55%, #12335e 100%);
  box-shadow: 0 0 10px rgba(116, 206, 255, 0.55);
}

.is-mars-orb {
  background: radial-gradient(circle at 30% 30%, #ffd5bc, #eb7a54 55%, #5c1e12 100%);
  box-shadow: 0 0 10px rgba(255, 150, 123, 0.55);
}

.is-saturn-orb {
  background: radial-gradient(circle at 30% 30%, #fff6dc, #e5cb8d 58%, #5e4b25 100%);
  box-shadow: 0 0 9px rgba(235, 213, 155, 0.42);
}

.is-saturn-orb::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 21px;
  height: 7px;
  border: 1px solid rgba(235, 213, 155, 0.72);
  border-radius: 50%;
  transform: translate(-50%, -50%) rotate(-18deg);
}

.dir-sat-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #dce6f4;
  box-shadow: 0 0 6px rgba(220, 230, 244, 0.5);
}

.dir-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1 1 auto;
}

.dir-title-row {
  display: flex;
  align-items: baseline;
  gap: 7px;
}

.dir-name {
  font: 500 14px/1.2 var(--font-ui);
  color: #eef5ff;
  letter-spacing: 0.02em;
}

.dir-branch .dir-name {
  font-size: 13px;
}

.dir-au {
  font: 10.5px/1.2 var(--mono);
  letter-spacing: 0.05em;
  color: var(--item-accent, var(--accent));
  opacity: 0.85;
}

.dir-sub {
  font: italic 11.5px/1.25 var(--font-ui);
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dir-badge {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--item-accent, var(--accent)) 45%, transparent);
  font: 10px/1.3 var(--mono);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--item-accent, var(--accent));
}

.dir-arrow {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--item-accent, var(--accent));
  opacity: 0;
  transform: translateX(-3px);
  transition: opacity 160ms ease, transform 160ms ease;
}

.dir-card:hover .dir-arrow,
.dir-card.is-active .dir-arrow,
.dir-branch:hover .dir-arrow,
.dir-branch.is-active .dir-arrow {
  opacity: 0.9;
  transform: translateX(0);
}

/* 火星笔记卫星清单 */
.dir-notes {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 4px 2px 24px;
}

.dir-note-item {
  --item-accent: #ffd6b5;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  color: #e6c6b5;
  transition:
    background-color 160ms ease,
    color 160ms ease,
    border-color 160ms ease,
    box-shadow 180ms ease;
}

.dir-note-item:hover,
.dir-note-item.is-active,
.dir-note-item.is-current,
.dir-note-item:focus-visible {
  background: rgba(255, 198, 166, 0.1);
  border-color: rgba(255, 206, 178, 0.25);
  color: #fff3eb;
}

:is(.dir-card, .dir-branch, .dir-note-item).is-current {
  box-shadow: inset 2px 0 color-mix(in srgb, var(--item-accent) 55%, transparent);
}

:is(.dir-card, .dir-branch, .dir-note-item):is(:hover, .is-active, :focus-visible) {
  box-shadow:
    inset 2px 0 var(--item-accent),
    inset 14px 0 16px -12px color-mix(in srgb, var(--item-accent) 65%, transparent);
}

.note-pip {
  flex-shrink: 0;
  width: 4.5px;
  height: 4.5px;
  border-radius: 50%;
  background: #ffd6b5;
  box-shadow: 0 0 6px #ffb99788;
}

.note-title {
  font: 400 12px/1.35 var(--font-article);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 底部定高历元状态栏（0.00px 绝对零跳动） */
.map-footer {
  position: relative;
  z-index: 2;
  flex-shrink: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0 18px;
  height: 40px;
  padding: 0 clamp(18px, 2.6vw, 32px);
  border-top: 1px solid rgba(176, 206, 240, 0.11);
  background: rgba(5, 9, 19, 0.34);
  font: 400 12px/1.3 var(--font-ui);
  color: var(--text-muted);
  overflow: hidden;
  opacity: 0;
  transform: translateY(6px);
}

.star-map:is([data-phase="open"], [data-phase="closing"]) .map-footer {
  opacity: 1;
  transform: translateY(0);
  transition: opacity 320ms ease 230ms, transform 360ms cubic-bezier(0.22, 1, 0.36, 1) 230ms;
}

.map-idle-status {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-style: italic;
  color: var(--text-subtle);
}

.idle-dots {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.idle-dots b {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #74ceff;
  opacity: 0.72;
}

.idle-dots b:nth-child(2) {
  background: #ff967b;
  opacity: 0.6;
}

.idle-dots b:nth-child(3) {
  background: #ebd59b;
  opacity: 0.5;
}

.idle-mobile {
  display: none;
}

.map-epoch {
  font: 10.5px/1.2 var(--mono);
  letter-spacing: 0.12em;
  color: rgba(154, 174, 200, 0.58);
  white-space: nowrap;
}

.map-brief {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 7px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  color: #e6f0fc;
}

.brief-dot {
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--brief-color, var(--accent));
  box-shadow: 0 0 9px var(--brief-color, var(--accent));
}

.brief-name {
  flex-shrink: 0;
  font-weight: 500;
  color: #fff;
}

.brief-course {
  flex-shrink: 0;
  padding-inline-end: 9px;
  border-inline-end: 1px solid #a1b7cf50;
  color: #f1f5fc;
  font: 11px/1.25 var(--mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.brief-course-arrow {
  margin-inline: 3px;
  color: var(--brief-color, var(--accent));
}

.brief-metric {
  flex-shrink: 0;
  font: 10.5px/1.2 var(--mono);
  letter-spacing: 0.06em;
  color: var(--brief-color, var(--accent));
  text-transform: uppercase;
}

.brief-sep {
  flex-shrink: 0;
  opacity: 0.45;
}

.brief-summary {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text-muted);
}

.brief-summary.is-cn {
  font: 400 12px/1.3 var(--font-article);
  color: #ffdfd0;
}

.brief-tag {
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid rgba(180, 210, 245, 0.22);
  font: italic 11px/1.3 var(--font-ui);
  color: var(--text-muted);
}

.brief-tag.is-action {
  border-color: color-mix(in srgb, var(--brief-color, var(--accent)) 45%, transparent);
  color: var(--brief-color, var(--accent));
}

/* 平板与移动端响应式：垂直优雅堆叠 */
@media (max-width: 880px) {
  .map-panel {
    border-radius: 20px;
    overflow-y: auto;
  }

  .map-body {
    grid-template-columns: minmax(0, 1fr);
    flex-shrink: 0;
    overflow: visible;
  }

  .orrery-pane {
    padding: 12px 14px 26px;
  }

  .solar-system {
    aspect-ratio: 1.32;
    min-height: 240px;
    max-height: 44svh;
  }

  .atlas-sidebar {
    border-left: 0;
    border-top: 1px solid rgba(176, 206, 240, 0.11);
    padding: 12px 16px 14px;
    gap: 6px;
    transform: translateY(6px);
  }

  .star-map:is([data-phase="open"], [data-phase="closing"]) .atlas-sidebar {
    transform: translateY(0);
  }

  .map-footer {
    grid-template-columns: minmax(0, 1fr);
    height: 36px;
  }

  .map-epoch,
  .map-close kbd,
  .brief-tag.is-action {
    display: none;
  }
}

@media (max-width: 520px) {
  .is-earth {
    --disc: 11px !important;
  }

  .is-mars {
    --disc: 10.5px !important;
  }

  .is-jupiter {
    --disc: 9px !important;
  }

  .is-saturn {
    --disc: 11px !important;
  }

  .is-saturn .map-disc::before {
    width: 24px;
    height: 8.5px;
  }

  .is-saturn .map-disc::after {
    width: 18px;
    height: 6.5px;
  }

  .is-uranus {
    --disc: 8.5px !important;
  }

  .is-uranus .map-disc::after {
    width: 16px;
    height: 5.5px;
  }

  .orbit-moon,
  .orbit-note {
    --disc: 4.5px !important;
  }

  .map-object[aria-current]::before {
    width: calc(var(--disc, 11px) + 5px);
    height: calc(var(--disc, 11px) + 5px);
  }

  .is-minor .map-label,
  .astro-deg.is-e,
  .astro-deg.is-w,
  .idle-desktop {
    display: none;
  }

  .idle-mobile {
    display: inline;
  }

  .map-label.is-cn {
    font-size: 10px;
  }

  .astro-legend {
    gap: 6px 10px;
    font-size: 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .star-map::backdrop,
  .map-panel,
  .map-header,
  .map-footer,
  .atlas-sidebar,
  .astrolabe-svg,
  .astro-deg,
  .astro-legend,
  .orbit::before,
  .orbit-body,
  .map-disc,
  .dir-card,
  .dir-branch,
  .dir-note-item {
    transition: none !important;
  }

  .star-map[data-phase="open"] .map-panel {
    clip-path: none;
    transform: none;
  }

  .panel-border-sheen,
  .tv-shutdown-beam {
    display: none;
  }

  .star-map[data-phase="closing"] .map-panel {
    animation: none;
  }

  .route-target {
    animation: none;
  }

  .route-pulse {
    display: none;
  }
}
</style>
