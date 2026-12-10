<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import MarsProjectTopology from '@/components/MarsProjectTopology.vue';
import { MARS_ORBIT_PATH, MARS_PROJECTS, MARS_README_PATH, MARS_SURFACE_PATH, marsProjectPath, type MarsProject, type MarsTargetId } from '@/data/marsProjects';
import { useFlight } from '@/composables/useFlight';
import type { MarsTargetPoint, MarsTerminalQuad } from '@/scene/MarsOutpostScene';
import { expandTerminalQuad, terminalMatrix } from '@/scene/marsTerminalProjection';

const props = defineProps<{ targets: MarsTargetPoint[]; terminalQuad: MarsTerminalQuad | null }>();
const emit = defineEmits<{ stationHover: [id: MarsTargetId | null]; terminalFocus: [progress: number] }>();
const route = useRoute();
const router = useRouter();
const { isStarMapOpen } = useFlight();
const readmeStage = ref<HTMLElement | null>(null);
const readmeTitle = ref<HTMLElement | null>(null);
const readmeScroll = ref<HTMLElement | null>(null);
const projectStage = ref<HTMLElement | null>(null);
const projectHeading = ref<HTMLElement | null>(null);
const isReading = computed(() => route.meta.marsSurface === 'readme');
const selectedProject = computed(() => MARS_PROJECTS.find(project => route.hash === `#${project.id}`) ?? MARS_PROJECTS[0]);
const displayedProject = shallowRef(selectedProject.value);
const projectRevealing = ref(false);
const projectDirection = ref(1);
const beamPulse = ref(0);
let projectSweep: Animation | null = null;
const tabRow = ref<HTMLElement | null>(null);
const tabCursor = ref({ left: 0, width: 0 });
let tabObserver: ResizeObserver | undefined;
const readmePhase = ref<'closed' | 'opening' | 'open' | 'closing'>('closed');
const readmeProgress = ref(0);
const readmeBounds = shallowRef<DOMRectReadOnly | null>(null);
const projectionQuery = window.matchMedia('(min-width: 921px) and (min-height: 521px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const canProject = ref(projectionQuery.matches);
const reducedMotion = ref(motionQuery.matches);
const isProjected = computed(() => canProject.value && props.terminalQuad !== null);

function progressBetween(progress: number, start: number, end: number): number {
  return Math.min(1, Math.max(0, (progress - start) / (end - start)));
}

function easeInOut(progress: number): number {
  return progress ** 2 * (3 - 2 * progress);
}

// Let the camera reach the terminal before the screen lights up. The same timeline runs backward on close.
const cameraFocus = computed(() => isProjected.value ? easeInOut(progressBetween(readmeProgress.value, 0, 0.43)) : 0);
const screenProgress = computed(() => isProjected.value ? progressBetween(readmeProgress.value, 0.48, 1) : readmeProgress.value);
const easedScreen = computed(() => easeInOut(screenProgress.value));
const beamOpacity = computed(() => {
  const progress = screenProgress.value;
  const brightness = 0.24 + 0.64 * (1 - easeInOut(progressBetween(progress, 0.67, 1)));
  return brightness * progressBetween(progress, 0, 0.12);
});
const projection = computed(() => {
  const source = props.terminalQuad;
  const bounds = readmeBounds.value;
  if (!isProjected.value || !source || !bounds || !bounds.width || !bounds.height) return null;
  const quad = expandTerminalQuad(source, bounds, easedScreen.value);
  return { source, quad, transform: terminalMatrix(quad, bounds) };
});
const terminalCorners = ['tl', 'tr', 'br', 'bl'] as const;
const readmeStyle = computed(() => ({
  '--project-accent': displayedProject.value?.accent ?? '#ffb88c',
  '--project-scan-angle': projectDirection.value === 1 ? '90deg' : '270deg',
  transform: projection.value?.transform ?? `scale(${0.97 + easedScreen.value * 0.03})`,
  opacity: isProjected.value ? (projection.value ? progressBetween(screenProgress.value, 0, 0.13) : 0) : easedScreen.value,
  '--scan-opacity': isProjected.value ? 1 - progressBetween(easedScreen.value, 0, 0.72) : 0,
  '--scan-radius': `${105 * progressBetween(screenProgress.value, 0, 0.35)}%`,
  '--content-opacity': readmePhase.value === 'closing' ? 0 :
    isProjected.value ? progressBetween(screenProgress.value, 0.45, 0.83) : 1,
}));
let readmeFrame = 0;
const lastTarget = ref<HTMLElement | null>(null);
const hoveredStation = ref<MarsTargetId | null>(null);
const focusedStation = ref<MarsTargetId | null>(null);
const panelSizes = ref<Partial<Record<MarsTargetId, { w: number; h: number }>>>({});
const panelEls = new Map<MarsTargetId, HTMLElement>();
let panelObserver: ResizeObserver | null = null;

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
  // Two equal-length chamfered paths starting at the leader tip (bottom-left) and meeting at top-right
  return {
    upper: `M ${i} ${h - i} L ${i} ${c} L ${c} ${i} L ${w - i} ${i}`,
    lower: `M ${i} ${h - i} L ${w - c} ${h - i} L ${w - i} ${h - c} L ${w - i} ${i}`,
  };
}

const projectCountLabel = String(MARS_PROJECTS.length).padStart(2, '0');

const places: { id: MarsTargetId; label: string; to: string; equipment?: string }[] = [
  { id: 'terminal', label: 'Project README', to: MARS_README_PATH },
  ...MARS_PROJECTS.map(project => ({
    id: project.id,
    label: project.name,
    equipment: project.station,
    to: marsProjectPath(project.id),
  })),
  { id: 'shuttle', label: 'Return to orbit', to: MARS_ORBIT_PATH },
];

const locations = computed(() => places.map(place => ({
  ...place,
  point: props.targets.find(point => point.id === place.id),
})));

const activeStation = computed<MarsTargetId | null>(() =>
  isReading.value ? (readmePhase.value === 'closing' ? null : selectedProject.value?.id ?? null)
    : (hoveredStation.value ?? focusedStation.value),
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
  return stack.split('·').map(item => item.trim()).filter(Boolean);
}

function returnToSurface() {
  if (!isReading.value || readmePhase.value !== 'closing') return;
  if (router.options.history.state.back === MARS_SURFACE_PATH) router.back();
  else void router.replace(MARS_SURFACE_PATH);
}

function animateReadme(target: 0 | 1) {
  cancelAnimationFrame(readmeFrame);
  const opening = target === 1;
  readmePhase.value = opening ? 'opening' : 'closing';
  const from = readmeProgress.value;
  const duration = (isProjected.value ? 680 : 180) * Math.abs(target - from);
  const delay = !opening && isProjected.value && screenProgress.value > 0.45 ? 100 : 0;
  let start: number | undefined;

  function finish() {
    readmeProgress.value = target;
    if (opening) readmePhase.value = 'open';
    else if (reducedMotion.value || !duration) returnToSurface();
    else readmeFrame = requestAnimationFrame(returnToSurface);
  }

  function step(now: number) {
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
  if (readmePhase.value !== 'closing') animateReadme(0);
}

function syncReadmeLayout() {
  canProject.value = projectionQuery.matches;
  reducedMotion.value = motionQuery.matches;
  readmeBounds.value = readmeStage.value?.getBoundingClientRect() ?? null;
}

function handleEscape(event: KeyboardEvent) {
  if (event.key === 'Escape' && isReading.value && !isStarMapOpen.value &&
      !document.querySelector('dialog.star-map[open]')) closeReadme();
}

watch(isReading, async (reading) => {
  if (reading) {
    hoveredStation.value = null;
    focusedStation.value = null;
    await nextTick();
    if (!isReading.value) return;
    syncReadmeLayout();
    if (readmePhase.value !== 'closing') animateReadme(1);
    return;
  }

  cancelAnimationFrame(readmeFrame);
  readmePhase.value = 'closed';
  readmeProgress.value = 0;
  readmeBounds.value = null;
  await nextTick();
  lastTarget.value?.focus({ preventScroll: true });
}, { immediate: true });

watch(activeStation, (id) => emit('stationHover', id), { immediate: true });
watch(cameraFocus, (progress) => emit('terminalFocus', progress));

function cancelProjectSweep() {
  projectSweep?.cancel();
  projectSweep = null;
}

async function sweepProject(stage: HTMLElement, project: MarsProject) {
  const current = getComputedStyle(stage);
  const opacity = Number(current.opacity);
  const transform = current.transform;
  cancelProjectSweep();
  const previousIndex = displayedProject.value ? MARS_PROJECTS.indexOf(displayedProject.value) : -1;
  const direction = MARS_PROJECTS.indexOf(project) > previousIndex ? 1 : -1;
  projectDirection.value = direction;
  const outgoing = stage.animate([
    { transform, opacity, '--mars-project-scan': '-7%', '--mars-project-signal': '0' },
    { opacity: opacity * 0.85, '--mars-project-scan': '35%', '--mars-project-signal': '0.64', offset: 0.54 },
    { transform: `translateX(${-18 * direction}px)`, opacity: 0, '--mars-project-scan': '108%', '--mars-project-signal': '0' },
  ], { duration: Math.max(40, 130 * opacity), easing: 'ease-in', fill: 'forwards' });
  projectSweep = outgoing;
  await outgoing.finished.catch(() => undefined);
  if (projectSweep !== outgoing) return;

  projectRevealing.value = true;
  displayedProject.value = project;
  if (isProjected.value) beamPulse.value++;
  const incoming = stage.animate([
    { transform: `translateX(${22 * direction}px)`, opacity: 0.22 },
    { transform: 'translateX(0)', opacity: 1 },
  ], { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  projectSweep = incoming;
  outgoing.cancel();
  await incoming.finished.catch(() => undefined);
  if (projectSweep === incoming) projectSweep = null;
}

watch([readmePhase, selectedProject, reducedMotion], ([phase, project, reduce]) => {
  const stage = projectStage.value;
  if (phase !== 'open' || reduce || !stage?.animate) {
    cancelProjectSweep();
    projectRevealing.value = false;
    beamPulse.value = 0;
    if (phase !== 'closing') displayedProject.value = project;
  } else if (project && project !== displayedProject.value) {
    void sweepProject(stage, project);
  } else if (projectSweep) {
    cancelProjectSweep();
  }
}, { flush: 'post' });

function positionTabCursor() {
  const tab = tabRow.value?.querySelector<HTMLElement>('[aria-current]');
  if (tab) tabCursor.value = { left: tab.offsetLeft, width: tab.offsetWidth };
}

watch(tabRow, (row) => {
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
}, { flush: 'post' });
watch(displayedProject, positionTabCursor, { flush: 'post' });

watch([readmePhase, () => displayedProject.value?.id], ([phase], [previousPhase]) => {
  if (phase !== 'open') return;
  if (readmeScroll.value) readmeScroll.value.scrollTop = 0;
  if (previousPhase !== 'open') {
    const heading = route.hash === `#${displayedProject.value?.id}` ? projectHeading.value : readmeTitle.value;
    heading?.focus({ preventScroll: true });
  }
}, { flush: 'post' });

onMounted(() => {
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
  cancelAnimationFrame(readmeFrame);
  cancelProjectSweep();
  emit('terminalFocus', 0);
  panelObserver?.disconnect();
  tabObserver?.disconnect();
  panelObserver = null;
  panelEls.clear();
  emit('stationHover', null);
  window.removeEventListener('keydown', handleEscape);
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
          @click="lastTarget = $event.currentTarget as HTMLElement"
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
      <svg v-if="projection" class="terminal-beams" aria-hidden="true" :style="{ '--terminal-beam-opacity': beamOpacity }">
        <defs>
          <linearGradient
            v-for="corner in terminalCorners"
            :key="corner"
            :id="`terminal-beam-${corner}`"
            gradientUnits="userSpaceOnUse"
            :x1="projection.source[corner].x" :y1="projection.source[corner].y"
            :x2="projection.quad[corner].x" :y2="projection.quad[corner].y"
          >
            <stop stop-color="#7ee8f2" />
            <stop offset="1" :stop-color="corner.endsWith('l') ? '#a1f3f5' : '#ffb88c'" />
          </linearGradient>
        </defs>
        <line
          v-for="corner in terminalCorners"
          :key="corner"
          :data-corner="corner"
          :x1="projection.source[corner].x" :y1="projection.source[corner].y"
          :x2="projection.quad[corner].x" :y2="projection.quad[corner].y"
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
          class="outpost-readme"
          :class="{ 'is-projected': isProjected }"
          :data-phase="readmePhase"
          :style="readmeStyle"
          :inert="readmePhase !== 'open'"
          aria-labelledby="mars-readme-title"
        >
          <div class="readme-scan" aria-hidden="true" />
          <div class="readme-bezel" aria-hidden="true" />
          <div v-if="beamPulse" :key="beamPulse" class="readme-refresh" aria-hidden="true" />
          <div class="readme-content">
            <header class="readme-header">
              <p class="readme-eyebrow">TERMINAL UPLINK · JEZERO OUTPOST · {{ projectCountLabel }} PROJECTS</p>
              <h1 id="mars-readme-title" ref="readmeTitle" tabindex="-1">Project README</h1>
              <button type="button" class="readme-close" @click="closeReadme">
                ← Return to surface <kbd aria-hidden="true">Esc</kbd>
              </button>
              <nav aria-label="Projects" class="readme-index">
                <div ref="tabRow" class="readme-tabs">
                  <RouterLink
                    v-for="project in MARS_PROJECTS"
                    :key="project.id"
                    :to="marsProjectPath(project.id)"
                    replace
                    :aria-current="displayedProject?.id === project.id ? 'location' : undefined"
                  >
                    {{ project.name }}
                  </RouterLink>
                  <span
                    v-show="tabCursor.width"
                    class="readme-tab-cursor"
                    :style="{ transform: `translateX(${tabCursor.left}px) scaleX(${tabCursor.width})` }"
                    aria-hidden="true"
                  />
                </div>
                <span v-if="displayedProject" class="readme-channel">{{ displayedProject.channel }}</span>
              </nav>
            </header>
            <div ref="readmeScroll" class="readme-scroll">
              <div ref="projectStage" class="project-stage">
                <article
                  v-if="displayedProject"
                  :id="displayedProject.id"
                  :key="displayedProject.id"
                  class="readme-project"
                  :class="{ 'is-revealing': projectRevealing }"
                >
                  <div class="project-detail">
                    <header class="project-reveal">
                      <p class="project-channel">{{ displayedProject.channel }}</p>
                      <div class="project-head">
                        <h2 ref="projectHeading" tabindex="-1">{{ displayedProject.name }}</h2>
                        <span class="project-station">{{ displayedProject.station }}</span>
                      </div>
                    </header>
                    <p class="project-summary project-reveal" style="--reveal-delay: 30ms">{{ displayedProject.summary }}</p>
                    <section class="project-highlights project-reveal" style="--reveal-delay: 60ms">
                      <h3>Architecture highlights</h3>
                      <ul>
                        <li v-for="point in displayedProject.points" :key="point">{{ point }}</li>
                      </ul>
                    </section>
                    <ul class="project-stack" aria-label="Tech stack">
                      <li
                        v-for="(tech, index) in splitStack(displayedProject.stack)"
                        :key="tech"
                        class="stack-chip project-reveal"
                        :style="{ '--reveal-delay': `${90 + index * 18}ms` }"
                      >
                        {{ tech }}
                      </li>
                    </ul>
                    <a
                      v-if="displayedProject.github"
                      class="project-link project-reveal"
                      style="--reveal-delay: 180ms"
                      :href="displayedProject.github"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>View on GitHub</span>
                      <span class="project-link-arrow" aria-hidden="true">↗</span>
                    </a>
                  </div>
                  <MarsProjectTopology :project="displayedProject" :animate="readmePhase === 'open' && !reducedMotion" />
                </article>
              </div>
            </div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
@property --mars-project-scan {
  syntax: '<percentage>';
  inherits: true;
  initial-value: -7%;
}

@property --mars-project-signal {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}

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
    linear-gradient(180deg, rgba(6, 8, 16, 0.56), transparent 24%, transparent 68%, rgba(16, 10, 13, 0.72)),
    radial-gradient(ellipse at 48% 46%, transparent 54%, rgba(16, 9, 15, 0.3));
}

.landing-interface.is-reading {
  visibility: hidden;
}

.outpost-title {
  position: absolute;
  top: clamp(68px, 10.5svh, 114px);
  left: var(--gutter);
  animation: station-arrival 540ms ease-out 200ms both;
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
  color: #f1d0c0;
  font: italic clamp(14px, 1.4vw, 16px)/1.3 var(--font-ui);
  text-shadow: 0 2px 10px rgba(20, 11, 15, 0.85);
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

.target-terminal { --marker-w: 110px; --marker-h: 64px; --marker-ink: #c1eaef; }
.target-pulseim { --marker-w: 112px; --marker-h: 74px; }
.target-onegate { --marker-w: 84px; --marker-h: 64px; }
.target-complianceagent { --marker-w: 86px; --marker-h: 60px; --marker-ink: #c1eaef; }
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
  opacity: 0.3;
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

  /* Diagonal leader shooting from locked bracket corner to panel bottom-left vertex */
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

  /* Glowing 3.5px anchor pip at the leader origin corner */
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

  /* Unfold frosted glass fill & copy left-to-right inside the two racing border traces */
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

  /* Dual equal-length SVG perimeter paths racing from leader tip (bottom-left) to top-right diagonal */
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

.readme-stage {
  position: absolute;
  inset: max(80px, 12svh) 10vw max(24px, 14svh);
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
  filter: drop-shadow(0 0 3px rgb(126 232 242 / 0.62));
}

.terminal-beams > line { opacity: var(--terminal-beam-opacity); }

.terminal-beam-pulse {
  fill: none;
  stroke-width: 2.8;
  stroke-linecap: round;
  stroke-dasharray: 0.16 1.2;
  animation: terminal-beam-pulse 420ms cubic-bezier(0.3, 0.7, 0.45, 1) both;
}

@keyframes terminal-beam-pulse {
  0% { stroke-dashoffset: 0.17; opacity: 0; }
  18% { opacity: 1; }
  74% { opacity: 0.9; }
  100% { stroke-dashoffset: -1.01; opacity: 0; }
}

.outpost-readme {
  position: absolute;
  z-index: 3;
  inset: 0;
  border-radius: 5px;
  background:
    linear-gradient(122deg, transparent 58%, rgb(197 235 255 / 0.053) 58.1%, transparent 79%),
    linear-gradient(170deg, rgb(11 18 30 / 0.93), rgb(14 24 36 / 0.88));
  box-shadow:
    0 24px 64px rgb(4 9 15 / 0.46),
    inset 0 0 0 1px rgb(199 226 233 / 0.37),
    inset 0 0 22px rgb(109 208 232 / 0.08);
  overflow: hidden;
  isolation: isolate;
  transform-origin: center;
}

.outpost-readme.is-projected {
  transform-origin: 0 0;
  background:
    linear-gradient(120deg, transparent 60%, rgb(197 235 255 / 0.06) 60.1%, transparent 79%),
    linear-gradient(170deg, rgb(10 19 31 / 0.72), rgb(10 20 31 / 0.42) 48%, rgb(11 19 30 / 0.40));
  -webkit-backdrop-filter: blur(5px) saturate(1.08);
  backdrop-filter: blur(5px) saturate(1.08);
}

.outpost-readme[data-phase='open'] {
  pointer-events: auto;
}

.readme-scan {
  position: absolute;
  inset: 0;
  background:
    repeating-linear-gradient(0deg, transparent 0 7px, rgb(126 232 242 / 0.12) 7px 8px),
    radial-gradient(ellipse at center, #123440, #06121e 76%);
  opacity: var(--scan-opacity);
  clip-path: ellipse(var(--scan-radius) var(--scan-radius) at center);
  pointer-events: none;
}

.readme-bezel,
.readme-bezel::after {
  --left-glow: linear-gradient(#7ee8f2, #7ee8f2);
  --right-glow: linear-gradient(#ffb88c, #ffb88c);
  --corner-length: 26px;
  --corner-stroke: 1.5px;
  position: absolute;
  inset: 0;
  z-index: 2;
  background:
    var(--left-glow) left top / var(--corner-length) var(--corner-stroke),
    var(--left-glow) left top / var(--corner-stroke) var(--corner-length),
    var(--left-glow) left bottom / var(--corner-length) var(--corner-stroke),
    var(--left-glow) left bottom / var(--corner-stroke) var(--corner-length),
    var(--right-glow) right top / var(--corner-length) var(--corner-stroke),
    var(--right-glow) right top / var(--corner-stroke) var(--corner-length),
    var(--right-glow) right bottom / var(--corner-length) var(--corner-stroke),
    var(--right-glow) right bottom / var(--corner-stroke) var(--corner-length);
  background-repeat: no-repeat;
  pointer-events: none;
}

.readme-refresh {
  position: absolute;
  z-index: 3;
  inset: 0 auto auto 0;
  width: 45%;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--project-accent), #ebffff 73%, transparent);
  filter: drop-shadow(0 0 5px var(--project-accent));
  pointer-events: none;
  animation: readme-refresh 420ms ease-out both;
}

@keyframes readme-refresh {
  from { transform: translateX(-100%); opacity: 0; }
  26% { opacity: 1; }
  to { transform: translateX(225%); opacity: 0; }
}

.readme-bezel::after {
  content: '';
  --corner-length: 13px;
  --corner-stroke: 1px;
  inset: 7px;
  border: 1px solid rgb(187 221 235 / 0.12);
  border-radius: 5px;
  opacity: 0.65;
}

.readme-content {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  opacity: var(--content-opacity);
}

.outpost-readme[data-phase='closing'] .readme-content {
  transition: opacity 90ms ease-out;
}

.readme-header {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px 16px;
  padding: 20px 26px 16px;
  border-bottom: 1px solid rgba(255, 216, 192, 0.14);
}

.readme-eyebrow {
  grid-column: 1 / -1;
  margin: 0;
  color: rgba(255, 205, 178, 0.72);
  font: 11px/1.25 var(--mono);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  white-space: nowrap;
}

.readme-header h1 {
  margin: 0;
  color: #fff4ee;
  font: 500 clamp(26px, 3.2vw, 42px)/1 var(--font-display);
  letter-spacing: 0.01em;
}

.readme-header h1:focus:not(:focus-visible),
.readme-project h2:focus:not(:focus-visible) {
  outline: none;
}

.readme-close {
  align-self: center;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border: 1px solid rgba(255, 211, 185, 0.28);
  border-radius: 6px;
  background: rgba(255, 211, 185, 0.07);
  color: #ffd8c2;
  font: 500 13px/1.2 var(--font-ui);
  letter-spacing: 0.02em;
  white-space: nowrap;
  box-shadow: inset 0 1px 0 rgba(255, 232, 216, 0.14);
  transition:
    border-color 180ms ease,
    background-color 180ms ease,
    color 180ms ease,
    box-shadow 200ms ease;
}

.readme-close kbd {
  padding: 2px 4px;
  border: 1px solid rgb(255 211 185 / 0.2);
  border-radius: 3px;
  font: 10px/1 var(--mono);
}

.readme-close:hover {
  border-color: rgba(255, 206, 176, 0.64);
  background: rgba(255, 198, 164, 0.15);
  color: #fff;
  box-shadow:
    0 0 16px rgba(255, 182, 142, 0.22),
    inset 0 1px 0 rgba(255, 236, 222, 0.24);
}

.readme-index {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px 12px;
  margin-top: 6px;
}

.readme-tabs {
  position: relative;
  display: flex;
  gap: clamp(2px, 0.7vw, 9px);
  max-width: 100%;
}

.readme-tab-cursor {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 1px;
  height: 1.5px;
  transform-origin: left center;
  background: var(--project-accent);
  box-shadow: 0 0 6px var(--project-accent);
  transition: transform 230ms cubic-bezier(0.22, 1, 0.36, 1), background-color 200ms ease;
  pointer-events: none;
}

.readme-channel {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 7px;
  border: 1px solid rgb(170 216 225 / 0.2);
  border-radius: 4px;
  color: var(--project-accent);
  font: 10px/1.25 var(--mono);
  letter-spacing: 0.03em;
}

.readme-channel::before {
  content: '';
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 5px currentColor;
}

.readme-tabs a {
  display: inline-flex;
  align-items: center;
  padding: 7px 10px;
  border: 0;
  color: rgba(247, 218, 203, 0.84);
  font: 500 13px/1.25 var(--font-ui);
  letter-spacing: 0.015em;
  text-decoration: none;
  transition:
    border-color 180ms ease,
    background-color 180ms ease,
    color 180ms ease,
    box-shadow 200ms ease;
}

.readme-tabs a:hover {
  background: rgba(255, 211, 185, 0.11);
  color: #fff;
}

.readme-tabs a[aria-current="location"] {
  background: rgba(255, 184, 146, 0.09);
  color: #fff6f0;
}

.readme-scroll {
  position: relative;
  z-index: 1;
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 4px 26px 28px;
}

.outpost-readme.is-projected .readme-scroll {
  background: linear-gradient(90deg, rgb(8 16 26 / 0.72), rgb(8 16 26 / 0.48) 43%, transparent 88%);
}

@supports not selector(::-webkit-scrollbar) {
  .readme-scroll {
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 196, 167, 0.34) transparent;
  }
}

.readme-scroll::-webkit-scrollbar {
  width: 4px;
}

.readme-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.readme-scroll::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: rgba(255, 196, 167, 0.3);
}

.readme-scroll::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 212, 186, 0.58);
}

.readme-scroll::-webkit-scrollbar-button {
  display: none;
  width: 0;
  height: 0;
}

.project-stage {
  position: relative;
  margin-top: 12px;
}

.project-stage::before,
.project-stage::after {
  content: '';
  position: absolute;
  z-index: 2;
  inset: 0;
  pointer-events: none;
  opacity: var(--mars-project-signal);
}

.project-stage::before {
  background: repeating-linear-gradient(0deg, transparent 0 4px, rgb(142 238 254 / 0.24) 4px 5px);
  mask-image: linear-gradient(var(--project-scan-angle),
    transparent calc(var(--mars-project-scan) - 25%),
    rgb(0 0 0 / 0.8) calc(var(--mars-project-scan) - 3%),
    transparent var(--mars-project-scan));
}

.project-stage::after {
  background: linear-gradient(var(--project-scan-angle),
    transparent calc(var(--mars-project-scan) - 24%),
    rgb(92 223 250 / 0.16) calc(var(--mars-project-scan) - 3%),
    rgb(139 242 255 / 0.34) calc(var(--mars-project-scan) - 2px),
    #b5fffa var(--mars-project-scan),
    transparent calc(var(--mars-project-scan) + 2px));
  mask-image: linear-gradient(180deg, transparent, #000 15% 82%, transparent);
  filter: drop-shadow(0 0 6px rgb(110 246 255 / 0.75));
}

.readme-project {
  display: grid;
  grid-template-columns: minmax(0, 52fr) minmax(0, 48fr);
  gap: clamp(16px, 2.2vw, 30px);
  padding-block: 8px 12px;
}

.project-detail { min-width: 0; }

.project-detail .project-channel {
  margin: 0 0 4px;
  color: var(--project-accent);
  font: 10px/1.4 var(--mono);
  letter-spacing: 0.095em;
}

.project-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 5px 16px;
}

.readme-project h2 {
  margin: 0;
  color: var(--project-accent);
  font: 500 clamp(26px, 2.9vw, 37px)/1.12 var(--font-display);
  overflow-wrap: anywhere;
}

.project-station {
  color: rgba(235, 200, 182, 0.68);
  font: italic 12.5px/1.2 var(--font-ui);
}

.readme-project p {
  margin: 10px 0 0;
  color: #ebdad4;
  font: 15.5px/1.66 var(--font-article);
  text-shadow: 0 1px 4px rgb(0 7 14 / 0.82);
}

.project-highlights {
  margin-top: 15px;
  padding: 11px 12px 11px 14px;
  border: 1px solid rgb(126 232 242 / 0.19);
  border-left-color: #74cdda;
  border-radius: 4px;
  background: linear-gradient(110deg, rgb(25 60 73 / 0.49), rgb(14 32 45 / 0.45));
}

.project-highlights h3 {
  margin: 0 0 7px;
  color: #9edbe5;
  font: 11px/1.4 var(--mono);
  letter-spacing: 0.075em;
  text-transform: uppercase;
}

.project-highlights ul {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: #e4ecec;
  font: 13px/1.55 var(--font-article);
}

.project-highlights li {
  display: grid;
  grid-template-columns: 6px minmax(0, 1fr);
  gap: 7px;
}

.project-highlights li::before {
  content: '';
  width: 4px;
  height: 4px;
  margin-top: 0.62em;
  transform: rotate(45deg);
  background: #8ce6ef;
  box-shadow: 0 0 4px #6ebfc8;
}

.is-revealing .project-reveal {
  animation: reveal-project-field 145ms ease-out var(--reveal-delay, 0ms) both;
}

@keyframes reveal-project-field {
  from { transform: translateY(5px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}

.project-stack {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.stack-chip {
  padding: 3px 9px;
  border: 1px solid rgba(255, 206, 178, 0.32);
  border-radius: 999px;
  background: rgba(255, 196, 162, 0.11);
  color: #ffd8c2;
  font: 11.5px/1.35 var(--mono);
  letter-spacing: 0.03em;
}

.project-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 14px;
  padding: 6px 13px;
  border: 1px solid rgba(255, 211, 185, 0.28);
  border-radius: 999px;
  background: rgba(255, 211, 185, 0.065);
  color: #ffd5bc;
  font: 500 13px/1.2 var(--font-ui);
  letter-spacing: 0.02em;
  text-decoration: none;
  box-shadow: inset 0 1px 0 rgba(255, 232, 216, 0.12);
  transition:
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 180ms ease,
    background-color 180ms ease,
    color 180ms ease,
    box-shadow 200ms ease;
}

.project-link:hover {
  transform: translateY(-1px);
  border-color: rgba(255, 206, 176, 0.68);
  background: rgba(255, 198, 164, 0.15);
  color: #fff;
  box-shadow:
    0 6px 18px rgba(10, 5, 12, 0.34),
    0 0 16px rgba(255, 182, 142, 0.24),
    inset 0 1px 0 rgba(255, 236, 222, 0.22);
}

.project-link-arrow {
  font: 500 12px/1 var(--mono);
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.project-link:hover .project-link-arrow {
  transform: translate(1.5px, -1.5px);
}

@media (max-width: 920px), (max-height: 520px) {
  .outpost-title {
    top: clamp(62px, 9.5svh, 92px);
  }

  .readme-stage {
    inset: 72px clamp(14px, 4vw, 32px) max(14px, 4svh);
  }
}

@media (max-width: 920px) {
  .readme-project { grid-template-columns: minmax(0, 1fr); }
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

@media (max-width: 480px) {
  .readme-header,
  .readme-scroll {
    padding-inline: 16px;
  }

  .readme-header {
    gap: 8px;
    padding-top: 18px;
    padding-bottom: 14px;
  }

  .readme-eyebrow {
    font-size: 10.5px;
    letter-spacing: 0.12em;
  }

  .readme-header h1 {
    font-size: clamp(22px, 6.4vw, 26px);
    white-space: nowrap;
  }

  .readme-close {
    padding: 6px 10px;
    font-size: 12px;
  }

  .readme-close kbd { display: none; }

  .readme-project h2 {
    font-size: 25px;
  }
}

@media (max-width: 410px) {
  .target-caption strong {
    font-size: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .outpost-title,
  .outpost-stations,
  .is-revealing .project-reveal,
  .readme-refresh,
  .terminal-beam-pulse {
    animation: none;
  }

  .readme-refresh,
  .terminal-beam-pulse { display: none; }

  .target-hud,
  .target-hud::before,
  .target-hud::after,
  .target-panel-reveal,
  .trace-line,
  .trace-end-dot,
  .target-frame,
  .target-caption,
  .target-return-icon,
  .outpost-readme[data-phase='closing'] .readme-content,
  .readme-close,
  .readme-tabs a,
  .readme-tab-cursor,
  .project-link,
  .project-link-arrow,
  .outpost-target,
  .outpost-target.is-active .target-hud::before,
  .outpost-target.is-active .target-hud::after,
  .outpost-target.is-active :is(.target-frame, .target-panel-reveal, .trace-line, .trace-end-dot) {
    transition: none;
  }
}
</style>
