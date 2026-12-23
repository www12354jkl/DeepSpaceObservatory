<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import MarsProjectTopology from '@/components/MarsProjectTopology.vue';
import {
  MARS_ORBIT_PATH,
  MARS_PROJECTS,
  MARS_README_PATH,
  MARS_SCREEN_STATIONS,
  MARS_SURFACE_PATH,
  MARS_TERMINAL_OVERVIEW,
  marsProjectPath,
  marsStationFromHash,
  type MarsProject,
  type MarsScreenStationId,
  type MarsStationFocusState,
  type MarsTargetId,
} from '@/data/marsProjects';
import { useFlight } from '@/composables/useFlight';
import type { MarsTargetPoint, MarsTerminalQuad } from '@/scene/MarsOutpostScene';
import { expandTerminalQuad, isTerminalQuadUsable, terminalMatrix } from '@/scene/marsTerminalProjection';

interface MarsScreenProjectionProp {
  quad: MarsTerminalQuad;
  station: MarsScreenStationId;
  valid: boolean;
}

const props = defineProps<{
  targets: MarsTargetPoint[];
  screenProjection: MarsScreenProjectionProp | null;
}>();

const emit = defineEmits<{
  stationHover: [id: MarsTargetId | null];
  stationFocus: [focus: MarsStationFocusState];
}>();

const route = useRoute();
const router = useRouter();
const { isStarMapOpen } = useFlight();

const readmeStage = ref<HTMLElement | null>(null);
const readmeScroll = ref<HTMLElement | null>(null);
const projectStage = ref<HTMLElement | null>(null);
const stationHeading = ref<HTMLElement | null>(null);
const tabRow = ref<HTMLElement | null>(null);
const tabCursor = ref({ left: 0, width: 0 });
let tabObserver: ResizeObserver | undefined;

const isReading = computed(() => route.meta.marsSurface === 'readme');
const targetStation = computed<MarsScreenStationId>(() => marsStationFromHash(route.hash));
const displayedStation = ref<MarsScreenStationId>(targetStation.value);

const displayedProject = computed<MarsProject | null>(() =>
  displayedStation.value === 'terminal'
    ? null
    : MARS_PROJECTS.find((project) => project.id === displayedStation.value) ?? MARS_PROJECTS[0]!,
);

const activeTheme = computed(() => {
  if (displayedProject.value) {
    return {
      phosphor: displayedProject.value.phosphor,
      accent: displayedProject.value.accent,
      glow: displayedProject.value.glow,
      channel: displayedProject.value.channel,
      title: displayedProject.value.name,
      stationTag: displayedProject.value.stationTag,
    };
  }
  return {
    phosphor: MARS_TERMINAL_OVERVIEW.phosphor,
    accent: MARS_TERMINAL_OVERVIEW.accent,
    glow: MARS_TERMINAL_OVERVIEW.glow,
    channel: MARS_TERMINAL_OVERVIEW.channel,
    title: MARS_TERMINAL_OVERVIEW.name,
    stationTag: MARS_TERMINAL_OVERVIEW.stationTag,
  };
});

const readmePhase = ref<'closed' | 'opening' | 'open' | 'closing'>('closed');
const readmeProgress = ref(0);
const readmeBounds = shallowRef<DOMRectReadOnly | null>(null);
const switchGlitch = ref(false);
const beamPulse = ref(0);
const noiseTileUrl = ref('');
const directoryHover = ref<MarsTargetId | null>(null);

// Real outpost top-down schematic coordinates mapped to a 320x132 viewBox matching MarsOutpostScene.ts
const SCHEMATIC_NODES: readonly {
  id: MarsTargetId;
  label: string;
  to: string;
  x: number;
  y: number;
  accent: string;
}[] = [
  { id: 'terminal', label: '00', to: MARS_README_PATH, x: 64, y: 108, accent: '#7ee8c8' },
  { id: 'pulseim', label: '01', to: marsProjectPath('pulseim'), x: 86, y: 50, accent: '#ffb266' },
  { id: 'onegate', label: '02', to: marsProjectPath('onegate'), x: 146, y: 74, accent: '#f4d068' },
  { id: 'complianceagent', label: '03', to: marsProjectPath('complianceagent'), x: 204, y: 52, accent: '#7ee8f2' },
  { id: 'shuttle', label: '↗', to: MARS_ORBIT_PATH, x: 278, y: 26, accent: '#ffdcb3' },
];

const SCHEMATIC_CABLES: readonly {
  from: MarsTargetId;
  to: MarsTargetId;
  d: string;
}[] = [
  { from: 'terminal', to: 'onegate', d: 'M 64 108 Q 108 98 146 74' },
  { from: 'onegate', to: 'pulseim', d: 'M 146 74 Q 112 68 86 50' },
  { from: 'onegate', to: 'complianceagent', d: 'M 146 74 Q 178 66 204 52' },
];

function isSchematicCableActive(from: MarsTargetId, to: MarsTargetId): boolean {
  const active = directoryHover.value;
  return active !== null && (active === from || active === to);
}

const activeDirectoryAccent = computed(() => {
  const id = directoryHover.value;
  if (!id) return MARS_TERMINAL_OVERVIEW.accent;
  return SCHEMATIC_NODES.find((node) => node.id === id)?.accent ?? MARS_TERMINAL_OVERVIEW.accent;
});

let readmeFrame = 0;
let switchTimer = 0;
let switchSeq = 0;
let stageAnim: Animation | null = null;
let unmounted = false;

const projectionQuery = window.matchMedia(
  '(min-width: 921px) and (min-height: 521px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
);
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const canProject = ref(projectionQuery.matches);
const reducedMotion = ref(motionQuery.matches);

// Strict station-locked quad validation: never project from a stale, behind-camera, or degenerate quad.
const activeQuad = computed<MarsTerminalQuad | null>(() => {
  if (!canProject.value) return null;
  const proj = props.screenProjection;
  if (!proj || !proj.valid || proj.station !== displayedStation.value) return null;
  return isTerminalQuadUsable(proj.quad, window.innerWidth, window.innerHeight) ? proj.quad : null;
});

const isProjected = computed(() => canProject.value && activeQuad.value !== null);

function progressBetween(progress: number, start: number, end: number): number {
  return Math.min(1, Math.max(0, (progress - start) / (end - start)));
}

function easeInOut(progress: number): number {
  return progress ** 2 * (3 - 2 * progress);
}

// 1) Camera approaches target station small screen (0 -> 0.43)
// 2) Glass lights up from horizontal center line & expands from station's 4 corners (0.48 -> 1)
const cameraFocus = computed(() =>
  canProject.value ? easeInOut(progressBetween(readmeProgress.value, 0, 0.43)) : 0,
);
const screenProgress = computed(() =>
  canProject.value ? progressBetween(readmeProgress.value, 0.48, 1) : readmeProgress.value,
);
const easedScreen = computed(() => easeInOut(screenProgress.value));

// Horizontal phosphor line raster open / collapse (vertical scale from center line)
const rasterScaleY = computed(() => {
  if (reducedMotion.value) return 1;
  const p = screenProgress.value;
  if (p <= 0.001) return 0.025;
  return 0.025 + 0.975 * easeInOut(progressBetween(p, 0.02, 0.34));
});

const rasterLineOpacity = computed(() => {
  if (reducedMotion.value) return 0;
  const p = screenProgress.value;
  if (p <= 0.005 || p >= 0.42) return 0;
  return progressBetween(p, 0.005, 0.09) * (1 - progressBetween(p, 0.14, 0.42));
});

// Guide beams: clearly visible during expansion/retraction, subtle & unobtrusive during quiet reading
const beamOpacity = computed(() => {
  if (!activeQuad.value || switchGlitch.value) return 0;
  const p = screenProgress.value;
  const settle = 0.12 + 0.62 * (1 - easeInOut(progressBetween(p, 0.64, 1)));
  return settle * progressBetween(p, 0, 0.14);
});

const projection = computed(() => {
  const source = activeQuad.value;
  const bounds = readmeBounds.value;
  if (!source || !bounds || !bounds.width || !bounds.height) return null;
  const expanded = expandTerminalQuad(source, bounds, easedScreen.value);
  const sy = rasterScaleY.value;
  const midL = { x: (expanded.tl.x + expanded.bl.x) * 0.5, y: (expanded.tl.y + expanded.bl.y) * 0.5 };
  const midR = { x: (expanded.tr.x + expanded.br.x) * 0.5, y: (expanded.tr.y + expanded.br.y) * 0.5 };
  const mixY = (mid: { x: number; y: number }, pt: { x: number; y: number }) => ({
    x: mid.x + (pt.x - mid.x) * sy,
    y: mid.y + (pt.y - mid.y) * sy,
  });
  const quad: MarsTerminalQuad = {
    tl: mixY(midL, expanded.tl),
    tr: mixY(midR, expanded.tr),
    br: mixY(midR, expanded.br),
    bl: mixY(midL, expanded.bl),
  };
  const transform = terminalMatrix(quad, bounds);
  if (transform === 'none') return null;
  return { source, quad, transform };
});

const terminalCorners = ['tl', 'tr', 'br', 'bl'] as const;

const readmeStyle = computed(() => {
  const hasProj = Boolean(projection.value);
  const transform = hasProj
    ? projection.value!.transform
    : `scale(${(0.97 + easedScreen.value * 0.03).toFixed(4)}) scaleY(${rasterScaleY.value.toFixed(4)})`;
  const opacity = canProject.value
    ? progressBetween(screenProgress.value, 0, 0.16)
    : easedScreen.value;
  const contentOpacity =
    readmePhase.value === 'closing'
      ? 0
      : canProject.value
        ? progressBetween(screenProgress.value, 0.44, 0.84)
        : 1;

  return {
    '--crt-accent': activeTheme.value.accent,
    '--crt-glow': activeTheme.value.glow,
    '--crt-noise-url': noiseTileUrl.value ? `url("${noiseTileUrl.value}")` : 'none',
    '--raster-line-opacity': rasterLineOpacity.value.toFixed(3),
    '--content-opacity': contentOpacity.toFixed(3),
    transform,
    opacity: opacity.toFixed(3),
  };
});

// Track per-station surface links so Esc always returns keyboard focus to the currently viewed station.
const targetRefs = new Map<MarsTargetId, HTMLElement>();
const hoveredStation = ref<MarsTargetId | null>(null);
const focusedStation = ref<MarsTargetId | null>(null);
const panelSizes = ref<Partial<Record<MarsTargetId, { w: number; h: number }>>>({});
const panelEls = new Map<MarsTargetId, HTMLElement>();
let panelObserver: ResizeObserver | null = null;

function setTargetLinkRef(id: MarsTargetId, el: unknown) {
  const domEl = (el as { $el?: unknown } | null)?.$el ?? el;
  if (domEl instanceof HTMLElement) targetRefs.set(id, domEl);
  else targetRefs.delete(id);
}

function measurePanel(id: MarsTargetId, el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  const w = Math.round(rect.width * 10) / 10;
  const h = Math.round(rect.height * 10) / 10;
  if (w <= 0 || h <= 0) return;
  const prev = panelSizes.value[id];
  if (prev && prev.w === w && prev.h === h) return;
  panelSizes.value = { ...panelSizes.value, [id]: { w, h } };
}

function setPanelRef(id: MarsTargetId, el: unknown) {
  const prev = panelEls.get(id);
  const next = el instanceof HTMLElement ? el : null;
  if (prev === next) return;
  if (prev) {
    panelObserver?.unobserve(prev);
    panelEls.delete(id);
  }
  if (next) {
    panelEls.set(id, next);
    panelObserver?.observe(next);
    measurePanel(id, next);
  }
}

function tracePaths(size: { w: number; h: number }) {
  const { w, h } = size;
  const i = 0.625;
  const c = 10.3;
  return {
    upper: `M ${i} ${h - i} L ${i} ${c} L ${c} ${i} L ${w - i} ${i}`,
    lower: `M ${i} ${h - i} L ${w - c} ${h - i} L ${w - i} ${h - c} L ${w - i} ${i}`,
  };
}

const places: { id: MarsTargetId; label: string; to: string; equipment?: string }[] = [
  { id: 'terminal', label: 'Project README', equipment: 'Field terminal', to: MARS_README_PATH },
  ...MARS_PROJECTS.map((project) => ({
    id: project.id,
    label: project.name,
    equipment: project.station,
    to: marsProjectPath(project.id),
  })),
  { id: 'shuttle', label: 'Return to orbit', to: MARS_ORBIT_PATH },
];

const locations = computed(() =>
  places.map((place) => ({
    ...place,
    point: props.targets.find((point) => point.id === place.id),
  })),
);

const activeStation = computed<MarsTargetId | null>(() =>
  isReading.value
    ? readmePhase.value === 'closing'
      ? null
      : displayedStation.value
    : hoveredStation.value ?? focusedStation.value,
);

function clearHover(id: MarsTargetId) {
  if (hoveredStation.value === id) hoveredStation.value = null;
}

function clearFocus(id: MarsTargetId) {
  if (focusedStation.value === id) focusedStation.value = null;
}

function focusStation(id: MarsTargetId, event: FocusEvent) {
  if ((event.currentTarget as HTMLElement).matches(':focus-visible')) focusedStation.value = id;
}

function splitStack(stack: string): string[] {
  return stack
    .split('·')
    .map((item) => item.trim())
    .filter(Boolean);
}

function clearSwitchWork() {
  switchSeq++;
  window.clearTimeout(switchTimer);
  switchTimer = 0;
  stageAnim?.cancel();
  stageAnim = null;
  switchGlitch.value = false;
}

function returnToSurface() {
  if (unmounted || !isReading.value || readmePhase.value !== 'closing') return;
  if (route.meta.world !== 'mars') return;
  if (router.options.history.state.back === MARS_SURFACE_PATH) router.back();
  else void router.replace(MARS_SURFACE_PATH);
}

function animateReadme(target: 0 | 1) {
  cancelAnimationFrame(readmeFrame);
  const opening = target === 1;
  readmePhase.value = opening ? 'opening' : 'closing';
  const from = readmeProgress.value;
  const duration = (canProject.value ? 660 : 180) * Math.abs(target - from);
  const delay = !opening && canProject.value && screenProgress.value > 0.45 ? 85 : 0;
  let start: number | undefined;

  function finish() {
    if (unmounted) return;
    readmeProgress.value = target;
    if (opening) readmePhase.value = 'open';
    else if (reducedMotion.value || !duration) returnToSurface();
    else readmeFrame = requestAnimationFrame(returnToSurface);
  }

  function step(now: number) {
    if (unmounted) return;
    start ??= now;
    const elapsed = now - start - delay;
    if (elapsed >= duration || reducedMotion.value) {
      finish();
      return;
    }
    readmeProgress.value = from + (target - from) * Math.max(0, elapsed / duration);
    readmeFrame = requestAnimationFrame(step);
  }

  if (reducedMotion.value || !duration) finish();
  else readmeFrame = requestAnimationFrame(step);
}

function closeReadme() {
  if (!isReading.value || readmePhase.value === 'closing') return;
  // Cancel any in-flight switch and lock onto the latest requested station before retracting.
  clearSwitchWork();
  displayedStation.value = targetStation.value;
  animateReadme(0);
}

function syncReadmeLayout() {
  canProject.value = projectionQuery.matches;
  reducedMotion.value = motionQuery.matches;
  readmeBounds.value = readmeStage.value?.getBoundingClientRect() ?? null;
}

function handleEscape(event: KeyboardEvent) {
  if (
    event.key === 'Escape' &&
    isReading.value &&
    !isStarMapOpen.value &&
    !document.querySelector('dialog.star-map[open]')
  ) {
    event.preventDefault();
    closeReadme();
  }
}

// Cancel timers & animations cleanly if user jumps via Star Map while reading.
watch(isStarMapOpen, (open) => {
  if (open && readmePhase.value === 'closing') {
    cancelAnimationFrame(readmeFrame);
    clearSwitchWork();
  }
});

watch(
  isReading,
  async (reading) => {
    if (reading) {
      hoveredStation.value = null;
      focusedStation.value = null;
      clearSwitchWork();
      displayedStation.value = targetStation.value;
      await nextTick();
      if (!isReading.value || unmounted) return;
      syncReadmeLayout();
      if (readmePhase.value !== 'closing') animateReadme(1);
      return;
    }

    const focusBackStation = displayedStation.value;
    cancelAnimationFrame(readmeFrame);
    clearSwitchWork();
    readmePhase.value = 'closed';
    readmeProgress.value = 0;
    readmeBounds.value = null;
    await nextTick();
    if (!unmounted && route.meta.marsSurface === 'landing') {
      targetRefs.get(focusBackStation)?.focus({ preventScroll: true });
    }
  },
  { immediate: true },
);

watch(activeStation, (id) => emit('stationHover', id), { immediate: true });

// Emit both target station and focus progress together so MarsOutpostScene glides smoothly behind the glass.
watch(
  [targetStation, cameraFocus, isReading],
  ([station, progress, reading]) => {
    emit('stationFocus', {
      station,
      progress: reading ? progress : 0,
    });
  },
  { immediate: true },
);

function performChannelSwitch(nextStation: MarsScreenStationId) {
  clearSwitchWork();
  const seq = switchSeq;

  if (reducedMotion.value || readmePhase.value !== 'open') {
    displayedStation.value = nextStation;
    return;
  }

  // Brief 120ms analog CRT tuning interference while background 3D camera glides to the new station.
  switchGlitch.value = true;
  const stage = projectStage.value;
  if (stage?.animate) {
    stageAnim = stage.animate(
      [
        { opacity: 1, filter: 'brightness(1.06)' },
        { opacity: 0.42, filter: 'brightness(1.18)' },
      ],
      { duration: 60, easing: 'ease-in', fill: 'forwards' },
    );
  }

  switchTimer = window.setTimeout(() => {
    if (unmounted || seq !== switchSeq) return;
    displayedStation.value = nextStation;
    if (isProjected.value) beamPulse.value++;

    if (stage?.animate) {
      stageAnim?.cancel();
      stageAnim = stage.animate(
        [
          { opacity: 0.35, transform: 'translateY(3px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 150, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }

    switchTimer = window.setTimeout(() => {
      if (unmounted || seq !== switchSeq) return;
      switchGlitch.value = false;
      switchTimer = 0;
    }, 75);
  }, 60);
}

watch(
  [readmePhase, targetStation, reducedMotion],
  ([phase, station]) => {
    if (phase === 'closing' || phase === 'closed') return;
    if (station !== displayedStation.value) {
      performChannelSwitch(station);
    }
  },
  { flush: 'post' },
);

function positionTabCursor() {
  const tab = tabRow.value?.querySelector<HTMLElement>('[aria-current="location"]');
  if (tab) {
    tabCursor.value = { left: tab.offsetLeft, width: tab.offsetWidth };
  }
}

function handleFontsReady() {
  if (!unmounted) positionTabCursor();
}

watch(
  tabRow,
  (row) => {
    tabObserver?.disconnect();
    if (!row) {
      tabCursor.value = { left: 0, width: 0 };
      return;
    }
    positionTabCursor();
    if (typeof ResizeObserver === 'undefined') return;
    tabObserver ??= new ResizeObserver(positionTabCursor);
    tabObserver.observe(row);
    for (const tab of row.querySelectorAll('a')) tabObserver.observe(tab);
  },
  { flush: 'post' },
);
watch(displayedStation, positionTabCursor, { flush: 'post' });

watch(
  [readmePhase, displayedStation],
  ([phase], [previousPhase]) => {
    if (phase !== 'open') return;
    if (readmeScroll.value) readmeScroll.value.scrollTop = 0;
    if (previousPhase !== 'open') {
      stationHeading.value?.focus({ preventScroll: true });
    }
  },
  { flush: 'post' },
);

function buildStaticNoiseTile(): string {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 20261223;
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const v = (seed >>> 24) & 0xff;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

onMounted(() => {
  noiseTileUrl.value = buildStaticNoiseTile();
  document.fonts?.ready.then(handleFontsReady).catch(() => {});
  document.fonts?.addEventListener?.('loadingdone', handleFontsReady);
  window.addEventListener('keydown', handleEscape);
  window.addEventListener('resize', syncReadmeLayout);
  projectionQuery.addEventListener('change', syncReadmeLayout);
  motionQuery.addEventListener('change', syncReadmeLayout);
  if (typeof ResizeObserver !== 'undefined') {
    panelObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        const id = el.dataset.panelId as MarsTargetId | undefined;
        if (id) measurePanel(id, el);
      }
    });
    for (const [id, el] of panelEls) {
      panelObserver.observe(el);
      measurePanel(id, el);
    }
  }
});

onBeforeUnmount(() => {
  unmounted = true;
  cancelAnimationFrame(readmeFrame);
  clearSwitchWork();
  emit('stationFocus', { station: 'terminal', progress: 0 });
  emit('stationHover', null);
  panelObserver?.disconnect();
  tabObserver?.disconnect();
  panelObserver = null;
  panelEls.clear();
  targetRefs.clear();
  window.removeEventListener('keydown', handleEscape);
  document.fonts?.removeEventListener?.('loadingdone', handleFontsReady);
  window.removeEventListener('resize', syncReadmeLayout);
  projectionQuery.removeEventListener('change', syncReadmeLayout);
  motionQuery.removeEventListener('change', syncReadmeLayout);
});
</script>

<template>
  <div class="mars-surface">
    <div class="landing-interface" :class="{ 'is-reading': isReading }" :inert="isReading">
      <header class="outpost-title">
        <div class="outpost-plate">
          <span>MARS</span>
          <span class="outpost-catalog">1.52 AU · JEZERO OUTPOST</span>
        </div>
        <h1>Mars Outpost</h1>
        <p>Select a station to explore.</p>
      </header>

      <nav v-if="targets.length" class="outpost-stations" aria-label="Mars Outpost stations">
        <RouterLink
          v-for="{ id, label, to, equipment, point } in locations"
          :key="id"
          :ref="(el) => setTargetLinkRef(id, el)"
          :to="to"
          class="outpost-target"
          :class="[`target-${id}`, { 'is-active': !isReading && activeStation === id }]"
          :data-target="id"
          :aria-label="equipment ? `${label} · ${equipment}` : label"
          :style="point ? { '--target-x': `${point.x}px`, '--target-y': `${point.y}px` } : undefined"
          @mouseenter="hoveredStation = id"
          @mouseleave="clearHover(id)"
          @focus="focusStation(id, $event)"
          @blur="clearFocus(id)"
        >
          <span class="target-frame" aria-hidden="true" />
          <span class="target-hud" aria-hidden="true">
            <span
              class="target-panel-box"
              :data-panel-id="id"
              :ref="(el) => setPanelRef(id, el)"
            >
              <span class="target-panel-reveal">
                <span class="target-caption">
                  <span class="target-label-row">
                    <strong>{{ label }}</strong>
                    <span v-if="id === 'shuttle'" class="target-return-icon">↗</span>
                  </span>
                  <small v-if="equipment">{{ equipment }}</small>
                </span>
              </span>
              <svg
                v-if="panelSizes[id]"
                class="caption-trace"
                :viewBox="`0 0 ${panelSizes[id]!.w} ${panelSizes[id]!.h}`"
                aria-hidden="true"
              >
                <path class="trace-line is-upper" :d="tracePaths(panelSizes[id]!).upper" pathLength="1" />
                <path class="trace-line is-lower" :d="tracePaths(panelSizes[id]!).lower" pathLength="1" />
                <circle class="trace-end-dot" :cx="panelSizes[id]!.w - 0.625" cy="0.625" r="1.85" />
              </svg>
            </span>
          </span>
        </RouterLink>
      </nav>
    </div>

    <template v-if="isReading">
      <svg
        v-if="projection"
        class="terminal-beams"
        aria-hidden="true"
        :style="{
          '--terminal-beam-opacity': beamOpacity,
          '--crt-accent': activeTheme.accent,
        }"
      >
        <defs>
          <linearGradient
            v-for="corner in terminalCorners"
            :key="corner"
            :id="`terminal-beam-${corner}`"
            gradientUnits="userSpaceOnUse"
            :x1="projection.source[corner].x"
            :y1="projection.source[corner].y"
            :x2="projection.quad[corner].x"
            :y2="projection.quad[corner].y"
          >
            <stop :stop-color="activeTheme.accent" stop-opacity="0.92" />
            <stop offset="1" :stop-color="activeTheme.accent" stop-opacity="0.28" />
          </linearGradient>
        </defs>
        <line
          v-for="corner in terminalCorners"
          :key="corner"
          :data-corner="corner"
          :x1="projection.source[corner].x"
          :y1="projection.source[corner].y"
          :x2="projection.quad[corner].x"
          :y2="projection.quad[corner].y"
          :stroke="`url(#terminal-beam-${corner})`"
        />
        <g v-if="beamPulse" :key="beamPulse">
          <path
            v-for="corner in terminalCorners"
            :key="corner"
            class="terminal-beam-pulse"
            :d="`M ${projection.source[corner].x} ${projection.source[corner].y} L ${projection.quad[corner].x} ${projection.quad[corner].y}`"
            :stroke="`url(#terminal-beam-${corner})`"
            pathLength="1"
          />
        </g>
      </svg>

      <div ref="readmeStage" class="readme-stage">
        <section
          class="outpost-crt"
          :class="{
            'is-projected': Boolean(projection),
            'is-glitching': switchGlitch,
          }"
          :data-phase="readmePhase"
          :data-phosphor="activeTheme.phosphor"
          :style="readmeStyle"
          :inert="readmePhase !== 'open'"
          aria-labelledby="mars-crt-heading"
        >
          <div class="crt-glass-sheen" aria-hidden="true" />
          <div class="crt-scanlines" aria-hidden="true" />
          <div class="crt-noise" aria-hidden="true" />
          <div class="crt-raster-line" aria-hidden="true" />

          <div class="crt-content">
            <header class="crt-topbar">
              <nav aria-label="火星站点频道" class="crt-channels">
                <div ref="tabRow" class="crt-tabs">
                  <span
                    v-show="tabCursor.width"
                    class="crt-tab-slider"
                    :style="{
                      width: `${tabCursor.width}px`,
                      transform: `translateX(${tabCursor.left}px)`,
                    }"
                    aria-hidden="true"
                  />
                  <RouterLink
                    v-for="station in MARS_SCREEN_STATIONS"
                    :key="station.id"
                    :to="station.to"
                    replace
                    :aria-current="displayedStation === station.id ? 'location' : undefined"
                  >
                    {{ station.shortTab }}
                  </RouterLink>
                </div>
              </nav>
              <button type="button" class="crt-exit" @click="closeReadme">
                ESC · RETURN
              </button>
            </header>

            <div ref="readmeScroll" class="crt-scroll">
              <div ref="projectStage" class="crt-stage">
                <!-- CH-01 / CH-02 / CH-03: Station Project Dossier -->
                <article
                  v-if="displayedProject"
                  :id="displayedProject.id"
                  :key="displayedProject.id"
                  class="crt-grid"
                >
                  <div class="crt-dossier">
                    <p class="crt-channel-id">{{ displayedProject.channel }}</p>
                    <h1 id="mars-crt-heading" ref="stationHeading" class="crt-title" tabindex="-1">
                      {{ displayedProject.name }}
                    </h1>
                    <div class="crt-station-subrow">
                      <span class="crt-station-tag">{{ displayedProject.stationTag }}</span>
                      <svg
                        class="crt-signal-wave"
                        :class="`is-${displayedProject.signalKind}`"
                        width="116"
                        height="18"
                        viewBox="0 0 116 18"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <rect x="2" y="8" width="2" height="2" opacity="0.45" />
                        <rect x="7" y="7" width="2" height="4" opacity="0.6" />
                        <rect x="12" y="8" width="2" height="2" opacity="0.5" />
                        <rect x="17" y="5" width="2" height="8" opacity="0.72" />
                        <rect x="22" y="3" width="2" height="12" opacity="0.86" />
                        <rect x="27" y="6" width="2" height="6" opacity="0.75" />
                        <rect x="32" y="8" width="2" height="2" opacity="0.5" />
                        <rect x="37" y="4" width="2" height="10" opacity="0.82" />
                        <rect x="42" y="1" width="2" height="16" opacity="1" />
                        <rect x="47" y="5" width="2" height="8" opacity="0.78" />
                        <rect x="52" y="2" width="2" height="14" opacity="0.92" />
                        <rect x="57" y="6" width="2" height="6" opacity="0.7" />
                        <rect x="62" y="3" width="2" height="12" opacity="0.88" />
                        <rect x="67" y="0" width="2" height="18" opacity="1" />
                        <rect x="72" y="4" width="2" height="10" opacity="0.85" />
                        <rect x="77" y="7" width="2" height="4" opacity="0.65" />
                        <rect x="82" y="5" width="2" height="8" opacity="0.74" />
                        <rect x="87" y="8" width="2" height="2" opacity="0.48" />
                        <rect x="92" y="6" width="2" height="6" opacity="0.62" />
                        <rect x="97" y="8" width="2" height="2" opacity="0.46" />
                        <rect x="102" y="7" width="2" height="4" opacity="0.52" />
                        <rect x="107" y="8" width="2" height="2" opacity="0.38" />
                        <rect x="112" y="8" width="2" height="2" opacity="0.3" />
                      </svg>
                    </div>

                    <p class="crt-summary">{{ displayedProject.summary }}</p>

                    <hr class="crt-rule" />

                    <section class="crt-section">
                      <h2>ARCHITECTURE</h2>
                      <ul class="crt-points">
                        <li v-for="point in displayedProject.points" :key="point">{{ point }}</li>
                      </ul>
                    </section>

                    <p class="crt-stack" aria-label="Tech stack">
                      <template v-for="(tech, idx) in splitStack(displayedProject.stack)" :key="tech">
                        <span v-if="idx > 0" class="crt-stack-dot" aria-hidden="true">·</span>
                        <span>{{ tech }}</span>
                      </template>
                    </p>

                    <a
                      v-if="displayedProject.github"
                      class="crt-github"
                      :href="displayedProject.github"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>View on GitHub</span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  </div>

                  <MarsProjectTopology
                    :project="displayedProject"
                    :animate="readmePhase === 'open' && !reducedMotion"
                  />
                </article>

                <!-- CH-00: Field Terminal Master Directory -->
                <article v-else id="terminal" key="terminal" class="crt-grid">
                  <div class="crt-dossier">
                    <p class="crt-channel-id">{{ MARS_TERMINAL_OVERVIEW.channel }}</p>
                    <h1 id="mars-crt-heading" ref="stationHeading" class="crt-title" tabindex="-1">
                      {{ MARS_TERMINAL_OVERVIEW.name }}
                    </h1>
                    <div class="crt-station-subrow">
                      <span class="crt-station-tag">{{ MARS_TERMINAL_OVERVIEW.stationTag }}</span>
                    </div>

                    <p class="crt-summary">{{ MARS_TERMINAL_OVERVIEW.summary }}</p>

                    <hr class="crt-rule" />

                    <section class="crt-section">
                      <h2>OUTPOST GUIDE</h2>
                      <ul class="crt-points">
                        <li v-for="point in MARS_TERMINAL_OVERVIEW.points" :key="point">{{ point }}</li>
                      </ul>
                    </section>

                    <p class="crt-colophon">{{ MARS_TERMINAL_OVERVIEW.colophon }}</p>
                  </div>

                  <aside class="crt-directory" aria-label="前哨站项目目录">
                    <div class="crt-schematic-head">
                      <h2 class="crt-dir-heading">OUTPOST SCHEMATIC</h2>
                      <span
                        class="crt-schematic-status"
                        :style="{ color: activeDirectoryAccent }"
                      >
                        {{ directoryHover ? `LINK · ${directoryHover.toUpperCase()}` : 'FIELD MAP' }}
                      </span>
                    </div>
                    <svg
                      class="crt-schematic"
                      viewBox="0 0 320 132"
                      role="group"
                      aria-label="火星前哨站平面线框图，悬停或点击节点联动目录"
                    >
                      <!-- Rover tracks curve -->
                      <path
                        class="sch-track"
                        d="M 88 128 C 118 96, 178 96, 224 72 C 254 56, 266 44, 278 26"
                        fill="none"
                      />
                      <!-- Solar array west of PulseIM -->
                      <rect class="sch-solar" x="28" y="34" width="22" height="10" rx="1" />
                      <rect class="sch-solar" x="28" y="46" width="22" height="10" rx="1" />
                      <line class="sch-cable" x1="50" y1="45" x2="86" y2="50" />
                      <!-- Inter-station cables -->
                      <path
                        v-for="cable in SCHEMATIC_CABLES"
                        :key="`${cable.from}-${cable.to}`"
                        class="sch-cable"
                        :class="{ 'is-active': isSchematicCableActive(cable.from, cable.to) }"
                        :style="{ '--sch-color': activeDirectoryAccent }"
                        :d="cable.d"
                        fill="none"
                      />
                      <!-- Station pads & interactive labels -->
                      <g
                        v-for="node in SCHEMATIC_NODES"
                        :key="node.id"
                        class="sch-node"
                        :class="{
                          'is-here': node.id === 'terminal',
                          'is-active': directoryHover === node.id,
                          'is-shuttle': node.id === 'shuttle',
                        }"
                        :style="{ '--sch-color': node.accent }"
                        :transform="`translate(${node.x} ${node.y})`"
                        role="link"
                        tabindex="0"
                        :aria-label="node.id === 'shuttle' ? '返回火星轨道' : `前往 ${node.id}`"
                        @mouseenter="directoryHover = node.id"
                        @mouseleave="directoryHover = null"
                        @focus="directoryHover = node.id"
                        @blur="directoryHover = null"
                        @click="node.id === 'shuttle' ? router.push(node.to) : router.replace(node.to)"
                        @keydown.enter.prevent="node.id === 'shuttle' ? router.push(node.to) : router.replace(node.to)"
                      >
                        <circle class="sch-ring" r="14" />
                        <circle class="sch-pad" r="9.5" />
                        <text y="3.5" text-anchor="middle">{{ node.label }}</text>
                      </g>
                    </svg>

                    <h2 class="crt-dir-heading">STATION DIRECTORY</h2>
                    <ul class="crt-dir-list">
                      <li v-for="project in MARS_PROJECTS" :key="project.id">
                        <RouterLink
                          :to="marsProjectPath(project.id)"
                          replace
                          class="crt-dir-item"
                          :class="{ 'is-linked': directoryHover === project.id }"
                          :style="{ '--item-accent': project.accent }"
                          @mouseenter="directoryHover = project.id"
                          @mouseleave="directoryHover = null"
                          @focus="directoryHover = project.id"
                          @blur="directoryHover = null"
                        >
                          <span class="crt-dir-code">CH-{{ project.channelCode }}</span>
                          <span class="crt-dir-meta">
                            <strong>{{ project.name }}</strong>
                            <small>{{ project.station }} · {{ project.stack }}</small>
                          </span>
                          <span class="crt-dir-go" aria-hidden="true">→</span>
                        </RouterLink>
                      </li>
                    </ul>

                    <ul class="crt-dir-telemetry" aria-label="装置频道速览">
                      <li v-for="(line, idx) in MARS_TERMINAL_OVERVIEW.telemetry" :key="line">
                        <span>{{ line }}</span>
                        <span
                          v-if="idx === MARS_TERMINAL_OVERVIEW.telemetry.length - 1"
                          class="crt-dir-cursor"
                          aria-hidden="true"
                        />
                      </li>
                    </ul>
                  </aside>
                </article>
              </div>
            </div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<style>
/* On-demand pixel display font: browsers only request zpix.woff2 once Mars CRT mounts. */
@font-face {
  font-family: 'Zpix';
  src: url('/fonts/zpix.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
</style>

<style scoped>
.mars-surface {
  position: fixed;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  color: #fff0e9;
}

.mars-surface::before {
  content: '';
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgba(6, 8, 16, 0.52), transparent 24%, transparent 72%, rgba(16, 10, 13, 0.64)),
    radial-gradient(ellipse at 48% 46%, transparent 56%, rgba(16, 9, 15, 0.28));
}

.landing-interface.is-reading {
  visibility: hidden;
}

.outpost-title {
  position: absolute;
  top: clamp(68px, 10.5svh, 114px);
  left: var(--gutter);
  isolation: isolate;
  animation: station-arrival 540ms ease-out 200ms both;
}

/* Soft localized atmospheric scrim under hero title extending cleanly past viewport edge (no hard cut) */
.outpost-title::before {
  content: '';
  position: absolute;
  top: -42px;
  right: -120px;
  bottom: -48px;
  left: calc(var(--gutter) * -1 - 24px);
  z-index: -1;
  background: radial-gradient(
    ellipse 82% 76% at 32% 52%,
    rgba(16, 11, 20, 0.50) 0%,
    rgba(16, 11, 20, 0.24) 52%,
    transparent 88%
  );
  pointer-events: none;
}

.outpost-plate {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 11px;
  margin-bottom: 8px;
  color: var(--accent, #ffc0a7);
  font: 500 13px/1.3 var(--font-ui);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  text-shadow: 0 2px 12px rgba(9, 6, 12, 0.85);
}

.outpost-plate::before {
  content: '';
  flex-shrink: 0;
  width: 24px;
  height: 1px;
  background: currentColor;
  box-shadow: 0 0 8px color-mix(in srgb, currentColor 55%, transparent);
}

.outpost-catalog {
  font: 11.5px/1.3 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.12em;
  color: #ffd5c2;
  opacity: 0.72;
}

.outpost-title h1 {
  margin: 0;
  font: 500 clamp(42px, 5.5vw, 76px)/0.95 var(--font-display);
  letter-spacing: 0.01em;
  text-shadow: 0 4px 24px rgba(24, 12, 16, 0.88);
}

.outpost-title p {
  margin: 10px 0 0;
  color: #fff0e6;
  font: italic clamp(14px, 1.4vw, 16px)/1.3 var(--font-ui);
  text-shadow: 0 1px 4px rgba(10, 6, 14, 0.92), 0 3px 16px rgba(14, 8, 16, 0.88);
}

.outpost-stations {
  position: absolute;
  inset: 0;
  animation: station-arrival 430ms ease-out 420ms both;
}

@keyframes station-arrival {
  from { opacity: 0; }
  to { opacity: 1; }
}

.outpost-target {
  --marker-w: 80px;
  --marker-h: 58px;
  --marker-ink: #ffd3aa;
  position: absolute;
  top: var(--target-y);
  left: var(--target-x);
  display: grid;
  place-items: center;
  width: var(--marker-w);
  height: var(--marker-h);
  transform: translate(-50%, -50%);
  color: #fff3ec;
  text-decoration: none;
  pointer-events: auto;
}

.target-terminal { --marker-w: 110px; --marker-h: 64px; --marker-ink: #9cf0d6; }
.target-pulseim { --marker-w: 112px; --marker-h: 74px; --marker-ink: #ffc68d; }
.target-onegate { --marker-w: 84px; --marker-h: 64px; --marker-ink: #f8de8b; }
.target-complianceagent { --marker-w: 86px; --marker-h: 60px; --marker-ink: #9ceef6; }
.target-shuttle { --marker-w: 102px; --marker-h: 58px; --marker-ink: #ffdcb3; }

.target-frame {
  --line: linear-gradient(var(--marker-ink), var(--marker-ink));
  position: absolute;
  inset: 0;
  background:
    var(--line) left top / 11px 1.25px,
    var(--line) left top / 1.25px 11px,
    var(--line) right top / 11px 1.25px,
    var(--line) right top / 1.25px 11px,
    var(--line) left bottom / 11px 1.25px,
    var(--line) left bottom / 1.25px 11px,
    var(--line) right bottom / 11px 1.25px,
    var(--line) right bottom / 1.25px 11px;
  background-repeat: no-repeat;
  opacity: 0.34;
  pointer-events: none;
  transition:
    transform 120ms cubic-bezier(0.22, 1, 0.36, 1) 265ms,
    opacity 120ms ease 265ms,
    filter 140ms ease 265ms;
}

.outpost-target.is-active {
  z-index: 2;
}

.outpost-target.is-active .target-frame {
  opacity: 0.98;
  transform: scale(0.92);
  filter:
    drop-shadow(0 0 5px var(--marker-ink))
    drop-shadow(0 0 10px color-mix(in srgb, var(--marker-ink) 45%, transparent));
  transition:
    transform 110ms cubic-bezier(0.22, 1, 0.36, 1) 0ms,
    opacity 110ms ease 0ms,
    filter 130ms ease 0ms;
}

.target-caption {
  display: grid;
  gap: 3px;
  white-space: nowrap;
}

.target-label-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.target-caption strong {
  color: #fff6f1;
  font: 500 15.5px/1.18 var(--font-ui);
  letter-spacing: 0.02em;
}

.target-return-icon {
  display: inline-block;
  color: var(--marker-ink);
  font: 500 12.5px/1 var(--mono);
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.outpost-target.is-active .target-return-icon {
  transform: translate(1.5px, -1.5px);
}

.target-caption small {
  color: color-mix(in srgb, var(--marker-ink) 68%, #f3ddd2);
  font: 400 12px/1.28 var(--mono);
  letter-spacing: 0.03em;
}

@media (min-width: 921px) and (min-height: 521px) and (hover: hover) and (pointer: fine) {
  .target-hud {
    --leader-rise: 24px;
    --leader-run: 19px;
    --leader-angle: -51.63deg;
    --leader-len: 30.61px;
    --leader-in-delay: 25ms;
    --leader-in: 105ms;
    --trace-in-delay: 135ms;
    --trace-in: 215ms;
    --panel-in-delay: 160ms;
    --panel-in: 185ms;
    --panel-out: 120ms;
    --trace-out: 165ms;
    --leader-out-delay: 170ms;
    --leader-out: 95ms;
    --pip-out-delay: 265ms;
    position: absolute;
    left: calc(var(--marker-w) * 0.04);
    bottom: calc(100% - var(--marker-h) * 0.04);
    padding: 0 0 var(--leader-rise) var(--leader-run);
    visibility: hidden;
    pointer-events: none;
    transition: visibility 0s calc(var(--pip-out-delay) + 65ms);
  }

  .target-pulseim .target-hud {
    --leader-rise: 30px;
    --leader-run: 20px;
    --leader-angle: -56.31deg;
    --leader-len: 36.06px;
  }

  .target-onegate .target-hud {
    --leader-rise: 26px;
    --leader-run: 19px;
    --leader-angle: -53.84deg;
    --leader-len: 32.2px;
  }

  .outpost-target.is-active .target-hud {
    visibility: visible;
    pointer-events: auto;
    transition-delay: 0s;
  }

  .target-hud::before {
    content: '';
    position: absolute;
    left: 0;
    bottom: 0;
    width: var(--leader-len);
    height: 1.25px;
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--marker-ink) 96%, #fff),
      color-mix(in srgb, var(--marker-ink) 78%, transparent)
    );
    box-shadow: 0 0 6px color-mix(in srgb, var(--marker-ink) 60%, transparent);
    transform: rotate(var(--leader-angle)) scaleX(0);
    transform-origin: left center;
    pointer-events: none;
    transition: transform var(--leader-out) cubic-bezier(0.4, 0, 0.8, 1) var(--leader-out-delay);
  }

  .target-hud::after {
    content: '';
    position: absolute;
    left: 0;
    bottom: 0;
    width: 3.5px;
    height: 3.5px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--marker-ink) 80%, #fff);
    box-shadow:
      0 0 6px var(--marker-ink),
      0 0 12px color-mix(in srgb, var(--marker-ink) 65%, transparent);
    opacity: 0;
    transform: translate(-50%, 50%) scale(0.3);
    pointer-events: none;
    transition: opacity 60ms ease var(--pip-out-delay), transform 60ms ease var(--pip-out-delay);
  }

  .outpost-target.is-active .target-hud::before {
    transform: rotate(var(--leader-angle)) scaleX(1);
    transition: transform var(--leader-in) cubic-bezier(0.25, 0.85, 0.35, 1) var(--leader-in-delay);
  }

  .outpost-target.is-active .target-hud::after {
    opacity: 1;
    transform: translate(-50%, 50%) scale(1);
    transition: opacity 75ms ease 10ms, transform 100ms cubic-bezier(0.22, 1, 0.36, 1) 10ms;
  }

  .target-panel-box {
    position: relative;
    display: block;
  }

  .target-panel-reveal {
    position: relative;
    display: block;
    clip-path: inset(-12px 100% -12px -12px);
    opacity: 0;
    transform: translateX(-5px);
    filter:
      drop-shadow(0 10px 22px rgba(7, 4, 10, 0.52))
      drop-shadow(0 0 12px color-mix(in srgb, var(--marker-ink) 16%, transparent));
    transition:
      clip-path var(--panel-out) cubic-bezier(0.4, 0, 0.8, 1) 0ms,
      opacity 105ms ease-in 0ms,
      transform var(--panel-out) cubic-bezier(0.4, 0, 0.8, 1) 0ms;
  }

  .outpost-target.is-active .target-panel-reveal {
    clip-path: inset(-12px -18px -12px -12px);
    opacity: 1;
    transform: translateX(0);
    transition:
      clip-path var(--panel-in) cubic-bezier(0.22, 1, 0.36, 1) var(--panel-in-delay),
      opacity 120ms ease-out var(--panel-in-delay),
      transform var(--panel-in) cubic-bezier(0.22, 1, 0.36, 1) var(--panel-in-delay);
  }

  .caption-trace {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }

  .trace-line {
    fill: none;
    stroke: color-mix(in srgb, var(--marker-ink) 88%, #fff);
    stroke-width: 1.25;
    stroke-linecap: butt;
    stroke-linejoin: miter;
    stroke-dasharray: 1.02;
    stroke-dashoffset: 1.02;
    opacity: 0;
    filter: drop-shadow(0 0 4px color-mix(in srgb, var(--marker-ink) 65%, transparent));
    transition:
      stroke-dashoffset var(--trace-out) cubic-bezier(0.4, 0, 0.78, 1) 0ms,
      opacity 22ms ease 148ms;
  }

  .trace-line.is-lower {
    stroke: color-mix(in srgb, var(--marker-ink) 74%, #fff);
  }

  .outpost-target.is-active .trace-line {
    stroke-dashoffset: 0;
    opacity: 1;
    transition:
      stroke-dashoffset var(--trace-in) cubic-bezier(0.24, 0.84, 0.32, 1) var(--trace-in-delay),
      opacity 20ms ease var(--trace-in-delay);
  }

  .trace-end-dot {
    fill: color-mix(in srgb, var(--marker-ink) 76%, #fff);
    filter: drop-shadow(0 0 5px var(--marker-ink));
    opacity: 0;
    transform-box: fill-box;
    transform-origin: center;
    transform: scale(0.25);
    transition: opacity 45ms ease 0ms, transform 45ms ease 0ms;
  }

  .outpost-target.is-active .trace-end-dot {
    opacity: 0.95;
    transform: scale(1);
    transition:
      opacity 80ms ease calc(var(--trace-in-delay) + var(--trace-in) - 25ms),
      transform 110ms cubic-bezier(0.22, 1, 0.36, 1) calc(var(--trace-in-delay) + var(--trace-in) - 25ms);
  }

  .target-caption {
    --chamfer: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
    position: relative;
    isolation: isolate;
    padding: 9px 15px 8px 14px;
    clip-path: var(--chamfer);
    background:
      radial-gradient(120px 28px at 14% 0%, color-mix(in srgb, var(--marker-ink) 16%, transparent), transparent 72%),
      linear-gradient(135deg, rgba(28, 19, 34, 0.82), rgba(16, 11, 22, 0.74));
    -webkit-backdrop-filter: blur(12px) saturate(1.18);
    backdrop-filter: blur(12px) saturate(1.18);
    text-shadow: 0 1px 4px rgba(10, 6, 12, 0.85);
  }
}

@media (min-width: 921px) and (max-width: 1080px) and (min-height: 521px) and (hover: hover) and (pointer: fine) {
  .target-shuttle .target-hud {
    --leader-rise: 22px;
    --leader-run: 10px;
    --leader-angle: -65.56deg;
    --leader-len: 24.17px;
  }
}

/* ============================================================================
 * Frameless CRT Glass Projection (MARS_OUTPOST_CRT.md · 04-pulseim-frameless-crt)
 * ============================================================================ */

.readme-stage {
  position: absolute;
  /* ~82% width × ~75% height on desktop, leaving TopBar above and the station's real 3D screen visible below */
  inset: clamp(68px, 10svh, 114px) max(8vw, calc(50vw - 568px)) clamp(28px, 11.5svh, 148px);
}

.terminal-beams {
  position: absolute;
  z-index: 2;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  pointer-events: none;
  stroke-width: 1px;
  mix-blend-mode: screen;
  filter: drop-shadow(0 0 3px color-mix(in srgb, var(--crt-accent, #ffb266) 65%, transparent));
}

.terminal-beams > line {
  opacity: var(--terminal-beam-opacity);
  transition: opacity 220ms ease;
}

.terminal-beam-pulse {
  fill: none;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-dasharray: 0.16 1.2;
}

@media (prefers-reduced-motion: no-preference) {
  .terminal-beam-pulse {
    animation: terminal-beam-pulse 420ms cubic-bezier(0.3, 0.7, 0.45, 1) both;
  }
}

@keyframes terminal-beam-pulse {
  0% { stroke-dashoffset: 0.17; opacity: 0; }
  18% { opacity: 1; }
  74% { opacity: 0.85; }
  100% { stroke-dashoffset: -1.01; opacity: 0; }
}

.outpost-crt {
  --crt-pixel-font: 'Zpix', var(--mono), ui-monospace, Consolas, monospace;
  --crt-body-font: system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  --crt-glass-core: rgba(13, 10, 9, 0.78);
  --crt-glass-edge: rgba(24, 15, 11, 0.42);
  position: absolute;
  z-index: 3;
  inset: 0;
  border-radius: 18px;
  /* Keep outer glass edges crisply transparent so 3D hardware stays readable around the perimeter */
  background:
    radial-gradient(ellipse 72% 70% at 38% 52%, var(--crt-glass-core), var(--crt-glass-edge) 76%, rgba(28, 18, 12, 0.28) 100%);
  -webkit-backdrop-filter: blur(2px) saturate(1.05);
  backdrop-filter: blur(2px) saturate(1.05);
  box-shadow:
    0 28px 72px rgba(4, 3, 6, 0.52),
    0 0 34px color-mix(in srgb, var(--crt-accent) 18%, transparent),
    inset 0 0 64px rgba(4, 3, 4, 0.68),
    inset 0 0 24px color-mix(in srgb, var(--crt-accent) 11%, transparent),
    inset 0 0 0 1px color-mix(in srgb, var(--crt-accent) 20%, transparent);
  overflow: hidden;
  isolation: isolate;
  transform-origin: center center;
}

.outpost-crt[data-phosphor='mint'] {
  --crt-glass-core: rgba(7, 15, 14, 0.78);
  --crt-glass-edge: rgba(11, 24, 21, 0.42);
}

.outpost-crt[data-phosphor='gold'] {
  --crt-glass-core: rgba(16, 13, 8, 0.78);
  --crt-glass-edge: rgba(26, 21, 12, 0.42);
}

.outpost-crt[data-phosphor='cyan'] {
  --crt-glass-core: rgba(7, 15, 20, 0.79);
  --crt-glass-edge: rgba(11, 25, 32, 0.44);
}

.outpost-crt.is-projected {
  transform-origin: 0 0;
}

.outpost-crt[data-phase='open'] {
  pointer-events: auto;
}

/* Subtle curved glass reflection & soft vignette rim */
.crt-glass-sheen {
  position: absolute;
  inset: 0;
  z-index: 4;
  border-radius: inherit;
  background:
    radial-gradient(ellipse 80% 42% at 22% -10%, rgba(255, 244, 232, 0.085), transparent 65%),
    linear-gradient(128deg, rgba(255, 242, 228, 0.045) 0%, transparent 28%, transparent 74%, rgba(255, 242, 228, 0.025) 100%);
  pointer-events: none;
}

/* Restrained horizontal CRT scanlines (0.08-0.12 target range; crisp & quiet over text) */
.crt-scanlines {
  position: absolute;
  inset: 0;
  z-index: 4;
  background: repeating-linear-gradient(
    0deg,
    transparent 0 2px,
    rgba(0, 0, 0, 0.58) 2px 3px
  );
  opacity: 0.1;
  pointer-events: none;
}

/* Restrained 20fps analog static snow grain (0.012-0.025 steady; brief 100-150ms spike on channel switch) */
.crt-noise {
  position: absolute;
  inset: -32px;
  z-index: 4;
  background-image: var(--crt-noise-url);
  background-size: 128px 128px;
  opacity: 0.02;
  mix-blend-mode: screen;
  pointer-events: none;
  transition: opacity 80ms ease;
}

.outpost-crt.is-glitching .crt-noise {
  opacity: 0.16;
}

@media (prefers-reduced-motion: no-preference) {
  .crt-noise {
    animation: crt-snow 300ms steps(6, end) infinite;
  }

  .outpost-crt.is-glitching .crt-content {
    animation: crt-tune-jitter 120ms steps(2, end) both;
  }
}

@keyframes crt-snow {
  0% { transform: translate(0, 0); }
  17% { transform: translate(-19px, 11px); }
  34% { transform: translate(14px, -17px); }
  51% { transform: translate(-9px, -21px); }
  68% { transform: translate(23px, 9px); }
  85% { transform: translate(-15px, 18px); }
  100% { transform: translate(0, 0); }
}

@keyframes crt-tune-jitter {
  0% { transform: translateX(-3px); }
  50% { transform: translateX(2px); }
  100% { transform: translateX(0); }
}

/* Horizontal phosphor ignition line during CRT power-on and beam collapse */
.crt-raster-line {
  position: absolute;
  left: 4%;
  right: 4%;
  top: 50%;
  height: 2px;
  z-index: 5;
  transform: translateY(-50%);
  background: linear-gradient(90deg, transparent, var(--crt-accent) 18%, #fff8ee 50%, var(--crt-accent) 82%, transparent);
  box-shadow: 0 0 18px var(--crt-accent), 0 0 36px var(--crt-glow);
  opacity: var(--raster-line-opacity);
  pointer-events: none;
}

.crt-content {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: clamp(16px, 2.2vh, 22px) clamp(22px, 2.8vw, 36px) clamp(14px, 1.9vh, 20px);
  opacity: var(--content-opacity);
}

.outpost-crt[data-phase='closing'] .crt-content {
  transition: opacity 85ms ease-out;
}

/* Single-row frameless top channel bar + ESC · RETURN */
.crt-topbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid color-mix(in srgb, var(--crt-accent) 36%, transparent);
}

.crt-channels {
  min-width: 0;
  flex: 1;
  overflow-x: auto;
  scrollbar-width: none;
}

.crt-channels::-webkit-scrollbar {
  display: none;
}

.crt-tabs {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: clamp(6px, 1.4vw, 22px);
}

.crt-tab-slider {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  border-radius: 2px;
  background: var(--crt-accent);
  box-shadow: 0 0 14px color-mix(in srgb, var(--crt-accent) 42%, transparent);
  transition:
    transform 230ms cubic-bezier(0.22, 1, 0.36, 1),
    width 230ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 180ms ease;
  pointer-events: none;
}

.crt-tabs a {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  padding: 5px 14px;
  color: color-mix(in srgb, var(--crt-accent) 82%, #f4eadf);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.3;
  font-size-adjust: from-font;
  letter-spacing: 0.08em;
  text-decoration: none;
  white-space: nowrap;
  -webkit-font-smoothing: none;
  transition: color 160ms ease;
}

.crt-tabs a:hover {
  color: #fffaf2;
}

.crt-tabs a[aria-current='location'] {
  color: #16100b;
}

.crt-tabs a:focus-visible,
.crt-exit:focus-visible,
.crt-github:focus-visible,
.crt-dir-item:focus-visible {
  outline: 1.5px solid color-mix(in srgb, var(--crt-accent) 92%, #fff);
  outline-offset: 3px;
  border-radius: 2px;
}

.crt-exit {
  flex-shrink: 0;
  padding: 5px 6px;
  border: 0;
  background: transparent;
  color: color-mix(in srgb, var(--crt-accent) 84%, #f4eadf);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.3;
  font-size-adjust: from-font;
  letter-spacing: 0.08em;
  white-space: nowrap;
  cursor: pointer;
  -webkit-font-smoothing: none;
  transition: color 160ms ease, text-shadow 160ms ease;
}

.crt-exit:hover {
  color: #fffaf2;
  text-shadow: 0 0 10px color-mix(in srgb, var(--crt-accent) 65%, transparent);
}

.crt-scroll {
  min-height: 0;
  flex: 1;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px 4px 4px;
}

@supports not selector(::-webkit-scrollbar) {
  .crt-scroll {
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--crt-accent) 34%, transparent) transparent;
  }
}

.crt-scroll::-webkit-scrollbar {
  width: 4px;
  height: 4px;
}

.crt-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.crt-scroll::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: color-mix(in srgb, var(--crt-accent) 30%, transparent);
}

.crt-scroll::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--crt-accent) 58%, transparent);
}

.crt-stage {
  position: relative;
}

/* 52% / 48% open two-column layout directly on glass (zero nested cards) */
.crt-grid {
  display: grid;
  grid-template-columns: minmax(0, 52fr) minmax(0, 48fr);
  gap: clamp(20px, 3vw, 42px);
  align-items: start;
}

.crt-dossier {
  position: relative;
  min-width: 0;
  isolation: isolate;
}

/* Feather-masked localized backdrop blur & darkening behind prose only (right: 0 avoids horizontal scrollWidth inflation) */
.crt-dossier::before {
  content: '';
  position: absolute;
  inset: -6px 0 -8px -10px;
  z-index: -1;
  background: radial-gradient(
    ellipse 86% 84% at 46% 48%,
    rgba(8, 7, 10, 0.54) 0%,
    rgba(8, 7, 10, 0.28) 54%,
    transparent 90%
  );
  -webkit-backdrop-filter: blur(6.5px);
  backdrop-filter: blur(6.5px);
  -webkit-mask-image: radial-gradient(ellipse 88% 86% at 46% 48%, #000 38%, rgba(0, 0, 0, 0.45) 66%, transparent 90%);
  mask-image: radial-gradient(ellipse 88% 86% at 46% 48%, #000 38%, rgba(0, 0, 0, 0.45) 66%, transparent 90%);
  pointer-events: none;
}

.crt-channel-id {
  margin: 0;
  color: color-mix(in srgb, var(--crt-accent) 84%, #f4e6d8);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.35;
  font-size-adjust: from-font;
  letter-spacing: 0.1em;
  -webkit-font-smoothing: none;
}

.crt-title {
  margin: 8px 0 0;
  color: color-mix(in srgb, var(--crt-accent) 92%, #fff6eb);
  font-family: var(--crt-pixel-font);
  font-size: 36px;
  line-height: 1.15;
  font-weight: 400;
  font-size-adjust: from-font;
  letter-spacing: 0.03em;
  text-shadow: 0 0 18px color-mix(in srgb, var(--crt-accent) 32%, transparent);
  -webkit-font-smoothing: none;
  overflow-wrap: anywhere;
}

.crt-title:focus {
  outline: none;
}

.crt-station-subrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin-top: 8px;
}

.crt-station-tag {
  color: color-mix(in srgb, var(--crt-accent) 82%, #f4e6d8);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.35;
  font-size-adjust: from-font;
  letter-spacing: 0.1em;
  -webkit-font-smoothing: none;
}

.crt-signal-wave {
  color: var(--crt-accent);
  opacity: 0.82;
}

@media (prefers-reduced-motion: no-preference) {
  /* PulseIM (wave): symmetrical bidirectional transceiver heartbeat */
  .crt-signal-wave.is-wave rect:nth-child(3n) {
    transform-origin: center;
    transform-box: fill-box;
    animation: wave-breathe 1.6s ease-in-out infinite alternate;
  }

  .crt-signal-wave.is-wave rect:nth-child(5n) {
    transform-origin: center;
    transform-box: fill-box;
    animation: wave-breathe 1.15s ease-in-out 0.3s infinite alternate;
  }

  /* OneGate (relay): staggered split-lane traffic cadence */
  .crt-signal-wave.is-relay rect:nth-child(odd) {
    transform-origin: bottom;
    transform-box: fill-box;
    animation: relay-pulse 1.5s steps(3, end) infinite;
  }

  .crt-signal-wave.is-relay rect:nth-child(even) {
    transform-origin: top;
    transform-box: fill-box;
    animation: relay-pulse 1.5s steps(3, end) 0.55s infinite;
  }

  /* ComplianceAgent (trace): left-to-right evidence scan sweep */
  .crt-signal-wave.is-trace rect {
    animation: trace-sweep 2.6s ease-in-out infinite;
  }

  .crt-signal-wave.is-trace rect:nth-child(n+6) { animation-delay: 0.25s; }
  .crt-signal-wave.is-trace rect:nth-child(n+11) { animation-delay: 0.5s; }
  .crt-signal-wave.is-trace rect:nth-child(n+16) { animation-delay: 0.75s; }
}

@keyframes wave-breathe {
  from { transform: scaleY(0.55); }
  to { transform: scaleY(1.16); }
}

@keyframes relay-pulse {
  0%, 100% { transform: scaleY(0.55); opacity: 0.45; }
  50% { transform: scaleY(1.08); opacity: 1; }
}

@keyframes trace-sweep {
  0%, 100% { opacity: 0.35; }
  45% { opacity: 1; }
}

/* Crisp system sans-serif 15-16px for Chinese prose: zero phosphor blur */
.crt-summary {
  margin: 12px 0 0;
  color: #f3eae1;
  font: 400 15.5px/1.64 var(--crt-body-font);
  letter-spacing: 0.01em;
}

.crt-rule {
  margin: 14px 0 12px;
  border: 0;
  height: 1px;
  background: color-mix(in srgb, var(--crt-accent) 38%, transparent);
}

.crt-section h2,
.crt-dir-heading {
  margin: 0 0 10px;
  color: color-mix(in srgb, var(--crt-accent) 90%, #fff4e8);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.35;
  font-weight: 400;
  font-size-adjust: from-font;
  letter-spacing: 0.12em;
  -webkit-font-smoothing: none;
}

.crt-points {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: rgba(244, 235, 226, 0.92);
  font: 400 15px/1.56 var(--crt-body-font);
}

.crt-points li {
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr);
  gap: 8px;
}

.crt-points li::before {
  content: '';
  width: 6px;
  height: 6px;
  margin-top: 0.56em;
  border: 1.25px solid var(--crt-accent);
  transform: rotate(45deg);
}

.crt-stack {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin: 13px 0 0;
  color: color-mix(in srgb, var(--crt-accent) 78%, #f5ece2);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.5;
  font-size-adjust: from-font;
  letter-spacing: 0.05em;
  -webkit-font-smoothing: none;
}

.crt-stack-dot {
  opacity: 0.58;
}

.crt-github {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 13px;
  padding: 8px 18px;
  border: 1px solid color-mix(in srgb, var(--crt-accent) 78%, transparent);
  border-radius: 3px;
  background: color-mix(in srgb, var(--crt-accent) 6%, transparent);
  color: color-mix(in srgb, var(--crt-accent) 92%, #fff8ee);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.3;
  font-size-adjust: from-font;
  letter-spacing: 0.07em;
  text-decoration: none;
  -webkit-font-smoothing: none;
  transition: background-color 160ms ease, color 160ms ease, box-shadow 180ms ease;
}

.crt-github:hover {
  background: color-mix(in srgb, var(--crt-accent) 18%, transparent);
  color: #fff;
  box-shadow: 0 0 18px color-mix(in srgb, var(--crt-accent) 28%, transparent);
}

.crt-colophon {
  margin: 12px 0 0;
  color: color-mix(in srgb, var(--crt-accent) 60%, #cfc6bc);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.45;
  -webkit-font-smoothing: none;
}

/* CH-00 Station Directory + Outpost Schematic right column */
.crt-directory {
  position: relative;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  isolation: isolate;
}

.crt-directory::before {
  content: '';
  position: absolute;
  inset: -6px 0 -8px -8px;
  z-index: -1;
  background: radial-gradient(
    ellipse 88% 86% at 50% 50%,
    rgba(7, 14, 13, 0.50) 0%,
    rgba(7, 14, 13, 0.24) 56%,
    transparent 90%
  );
  -webkit-backdrop-filter: blur(5.5px);
  backdrop-filter: blur(5.5px);
  -webkit-mask-image: radial-gradient(ellipse 88% 86% at 50% 50%, #000 40%, rgba(0, 0, 0, 0.42) 68%, transparent 90%);
  mask-image: radial-gradient(ellipse 88% 86% at 50% 50%, #000 40%, rgba(0, 0, 0, 0.42) 68%, transparent 90%);
  pointer-events: none;
}

.crt-schematic-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.crt-schematic-head .crt-dir-heading {
  margin-bottom: 0;
}

.crt-schematic-status {
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.2;
  letter-spacing: 0.08em;
  -webkit-font-smoothing: none;
  transition: color 160ms ease;
}

.crt-schematic {
  display: block;
  width: 100%;
  max-height: 98px;
  margin-bottom: 2px;
  background:
    linear-gradient(to right, color-mix(in srgb, var(--crt-accent) 7%, transparent) 1px, transparent 1px) 0 0 / 16px 16px,
    linear-gradient(to bottom, color-mix(in srgb, var(--crt-accent) 7%, transparent) 1px, transparent 1px) 0 0 / 16px 16px;
  border-radius: 6px;
}

.sch-track {
  stroke: rgba(210, 224, 218, 0.22);
  stroke-width: 1.1;
  stroke-dasharray: 2 3;
}

.sch-solar {
  fill: rgba(126, 232, 200, 0.08);
  stroke: rgba(126, 232, 200, 0.34);
  stroke-width: 0.9;
}

.sch-cable {
  stroke: rgba(126, 232, 200, 0.32);
  stroke-width: 1.2;
  transition: stroke 160ms ease, stroke-width 160ms ease, filter 160ms ease;
}

.sch-cable.is-active {
  stroke: var(--sch-color, var(--crt-accent));
  stroke-width: 2;
  filter: drop-shadow(0 0 4px var(--sch-color, var(--crt-accent)));
}

.sch-node {
  cursor: pointer;
  outline: none;
}

.sch-ring {
  fill: none;
  stroke: var(--sch-color);
  stroke-width: 1;
  opacity: 0;
  transition: opacity 160ms ease, transform 160ms ease;
}

.sch-pad {
  fill: rgba(8, 16, 15, 0.85);
  stroke: var(--sch-color);
  stroke-width: 1.15;
  transition: fill 160ms ease, stroke-width 160ms ease;
}

.sch-node.is-here .sch-ring {
  opacity: 0.55;
  stroke-dasharray: 2 2;
}

.sch-node.is-active .sch-ring,
.sch-node:focus-visible .sch-ring {
  opacity: 0.92;
  transform: scale(1.1);
}

.sch-node.is-active .sch-pad,
.sch-node:focus-visible .sch-pad {
  fill: color-mix(in srgb, var(--sch-color) 28%, rgba(8, 16, 15, 0.92));
  stroke-width: 1.8;
}

.sch-node text {
  fill: color-mix(in srgb, var(--sch-color) 72%, #fff);
  font-family: var(--crt-pixel-font);
  font-size: 9px;
  pointer-events: none;
}

.crt-dir-list {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid color-mix(in srgb, var(--crt-accent) 24%, transparent);
}

.crt-dir-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 8px 6px;
  border-bottom: 1px solid color-mix(in srgb, var(--crt-accent) 18%, transparent);
  background: transparent;
  color: #f2ebe3;
  text-decoration: none;
  transition: border-color 160ms ease, background-color 160ms ease, padding-left 160ms ease;
}

.crt-dir-item:hover,
.crt-dir-item.is-linked {
  border-bottom-color: color-mix(in srgb, var(--item-accent) 76%, transparent);
  background: color-mix(in srgb, var(--item-accent) 10%, transparent);
  padding-left: 10px;
}

.crt-dir-code {
  padding: 3px 7px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--item-accent) 18%, transparent);
  color: var(--item-accent);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  line-height: 1.25;
  -webkit-font-smoothing: none;
}

.crt-dir-meta {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.crt-dir-meta strong {
  color: color-mix(in srgb, var(--item-accent) 70%, #fff);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  -webkit-font-smoothing: none;
}

.crt-dir-meta small {
  color: rgba(235, 228, 220, 0.78);
  font: 13px/1.4 var(--crt-body-font);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.crt-dir-go {
  color: var(--item-accent);
  font-family: var(--crt-pixel-font);
  font-size: 12px;
}

.crt-dir-telemetry {
  display: grid;
  gap: 3px;
  margin: 2px 0 0;
  padding: 7px 0 0;
  list-style: none;
  border-top: 1px solid color-mix(in srgb, var(--crt-accent) 24%, transparent);
  color: rgba(232, 240, 236, 0.86);
  font: 12.5px/1.42 var(--crt-body-font);
}

.crt-dir-cursor {
  display: inline-block;
  width: 7px;
  height: 12px;
  margin-left: 6px;
  vertical-align: -1px;
  background: var(--crt-accent);
}

@media (prefers-reduced-motion: no-preference) {
  .crt-dir-cursor {
    animation: dir-blink 1.05s steps(2, start) infinite;
  }
}

@keyframes dir-blink {
  to { visibility: hidden; }
}

/* ============================================================================
 * Responsive & Mobile <= 920px (Single column + preserved 3+2 landing buttons)
 * ============================================================================ */

@media (max-width: 960px) {
  .crt-title {
    font-size: 24px;
  }
}

@media (max-width: 920px), (max-height: 520px) {
  .outpost-title {
    top: clamp(62px, 9.5svh, 92px);
  }

  .readme-stage {
    inset: 68px clamp(12px, 3.5vw, 24px) max(12px, 3svh);
  }

  .outpost-crt {
    border-radius: 14px;
  }

  .crt-content {
    padding: 14px 16px 16px;
  }
}

@media (max-width: 920px) {
  .crt-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }

  .crt-topbar {
    flex-wrap: wrap;
    gap: 8px 12px;
  }

  .crt-title {
    font-size: 24px;
  }
}

@media (max-width: 920px), (max-height: 520px), (hover: none), (pointer: coarse) {
  .outpost-stations {
    inset: auto clamp(14px, 4vw, var(--gutter)) 16px;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 7px;
  }

  .outpost-target {
    position: relative;
    top: auto;
    left: auto;
    min-width: 0;
    width: auto;
    min-height: 46px;
    height: auto;
    transform: none;
    border-radius: 10px;
    border: 1px solid rgba(255, 211, 185, 0.24);
    background: linear-gradient(180deg, rgba(24, 15, 25, 0.8), rgba(16, 10, 18, 0.74));
    -webkit-backdrop-filter: blur(12px) saturate(1.12);
    backdrop-filter: blur(12px) saturate(1.12);
    box-shadow:
      0 6px 18px rgba(8, 4, 10, 0.36),
      inset 0 1px 0 rgba(255, 224, 200, 0.14);
    transition: border-color 180ms ease, background-color 180ms ease, box-shadow 200ms ease;
  }

  .target-terminal,
  .target-pulseim,
  .target-onegate {
    grid-column: span 2;
  }

  .target-complianceagent,
  .target-shuttle {
    grid-column: span 3;
  }

  .target-shuttle {
    border-color: rgba(255, 220, 179, 0.32);
  }

  .outpost-target.is-active {
    border-color: color-mix(in srgb, var(--marker-ink) 78%, transparent);
    background: linear-gradient(180deg, rgba(30, 19, 32, 0.9), rgba(19, 12, 22, 0.86));
    box-shadow:
      0 8px 20px rgba(8, 4, 10, 0.45),
      0 0 14px color-mix(in srgb, var(--marker-ink) 20%, transparent),
      inset 0 1px 0 color-mix(in srgb, var(--marker-ink) 32%, transparent);
  }

  .target-panel-box,
  .target-panel-reveal {
    display: contents;
  }

  .caption-trace {
    display: none;
  }

  .target-caption {
    padding: 4px;
  }

  .target-label-row {
    gap: 5px;
  }

  .target-caption strong { font-size: 13px; }
  .target-frame,
  .target-caption small {
    display: none;
  }
}

@media (max-width: 600px) {
  .crt-topbar {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding-bottom: 10px;
  }

  .crt-exit {
    order: -1;
    align-self: flex-end;
    padding: 2px 0;
  }

  .crt-channels {
    overflow-x: visible;
  }

  .crt-tabs {
    display: flex;
    width: 100%;
    justify-content: space-between;
    gap: 2px;
  }

  .crt-tabs a {
    padding: 4px 5px;
    font-size: 11px;
    letter-spacing: 0.02em;
  }
}

@media (max-width: 480px) {
  .crt-summary {
    font-size: 15px;
  }

  .crt-points {
    font-size: 14.5px;
  }
}

@media (max-width: 410px) {
  .target-caption strong {
    font-size: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .outpost-title,
  .outpost-stations {
    animation: none;
  }

  .crt-noise,
  .crt-raster-line,
  .terminal-beam-pulse {
    display: none;
  }

  .target-hud,
  .target-hud::before,
  .target-hud::after,
  .target-panel-reveal,
  .trace-line,
  .trace-end-dot,
  .target-frame,
  .target-caption,
  .target-return-icon,
  .outpost-crt[data-phase='closing'] .crt-content,
  .crt-tabs a,
  .crt-tab-slider,
  .crt-exit,
  .crt-github,
  .crt-dir-item,
  .outpost-target,
  .outpost-target.is-active .target-hud::before,
  .outpost-target.is-active .target-hud::after,
  .outpost-target.is-active :is(.target-frame, .target-panel-reveal, .trace-line, .trace-end-dot) {
    transition: none;
  }
}
</style>
