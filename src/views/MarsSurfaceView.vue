<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { MARS_ORBIT_PATH, MARS_PROJECTS, MARS_README_PATH, MARS_SURFACE_PATH, marsProjectPath, type MarsTargetId } from '@/data/marsProjects';
import { useFlight } from '@/composables/useFlight';
import type { MarsTargetPoint } from '@/scene/MarsOutpostScene';

const props = defineProps<{ targets: MarsTargetPoint[] }>();
const emit = defineEmits<{ stationHover: [id: MarsTargetId | null] }>();
const route = useRoute();
const router = useRouter();
const { isStarMapOpen } = useFlight();
const readmeTitle = ref<HTMLElement | null>(null);
const readmeScroll = ref<HTMLElement | null>(null);
const isReading = computed(() => route.meta.marsSurface === 'readme');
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
  isReading.value ? null : (hoveredStation.value ?? focusedStation.value),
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

function closeReadme() {
  if (router.options.history.state.back === MARS_SURFACE_PATH) router.back();
  else void router.replace(MARS_SURFACE_PATH);
}

function handleEscape(event: KeyboardEvent) {
  if (event.key === 'Escape' && isReading.value && !isStarMapOpen.value &&
      !document.querySelector('dialog.star-map[open]')) closeReadme();
}

watch(isReading, (reading) => {
  if (reading) {
    hoveredStation.value = null;
    focusedStation.value = null;
  }
});

watch(activeStation, (id) => emit('stationHover', id));

watch(() => [isReading.value, route.hash] as const, async ([reading, hash], previous) => {
  await nextTick();
  if (!reading) {
    if (previous?.[0]) lastTarget.value?.focus({ preventScroll: true });
    return;
  }

  const container = readmeScroll.value;
  const project = MARS_PROJECTS.find(item => `#${item.id}` === hash);
  const section = project ? document.getElementById(project.id) : null;
  if (container && section) {
    const top = section.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTop += top - 18;
    section.querySelector('h2')?.focus({ preventScroll: true });
  } else {
    if (container) container.scrollTop = 0;
    readmeTitle.value?.focus({ preventScroll: true });
  }
}, { immediate: true });

onMounted(() => {
  window.addEventListener('keydown', handleEscape);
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
  panelObserver?.disconnect();
  panelObserver = null;
  panelEls.clear();
  emit('stationHover', null);
  window.removeEventListener('keydown', handleEscape);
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
          :class="[`target-${id}`, { 'is-active': activeStation === id }]"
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

    <section v-if="isReading" class="outpost-readme" aria-labelledby="mars-readme-title">
      <header class="readme-header">
        <p class="readme-eyebrow">OUTPOST ARCHIVE · {{ projectCountLabel }} PROJECTS</p>
        <h1 id="mars-readme-title" ref="readmeTitle" tabindex="-1">Project README</h1>
        <button type="button" class="readme-close" @click="closeReadme">← Back to surface</button>
        <nav aria-label="Projects" class="readme-index">
          <RouterLink
            v-for="project in MARS_PROJECTS"
            :key="project.id"
            :to="marsProjectPath(project.id)"
            :aria-current="route.hash === `#${project.id}` ? 'location' : undefined"
          >
            {{ project.name }}
          </RouterLink>
        </nav>
      </header>
      <div ref="readmeScroll" class="readme-scroll">
        <p class="readme-intro">这里收录了我做的一些项目。选一个看看，也可以继续去 GitHub 读源码和文档。</p>
        <article
          v-for="project in MARS_PROJECTS"
          :id="project.id"
          :key="project.id"
          class="readme-project"
          :class="{ 'is-selected': route.hash === `#${project.id}` }"
        >
          <div class="project-head">
            <h2 tabindex="-1">{{ project.name }}</h2>
            <span class="project-station">{{ project.station }}</span>
          </div>
          <p>{{ project.summary }}</p>
          <ul class="project-stack" aria-label="Tech stack">
            <li v-for="tech in splitStack(project.stack)" :key="tech" class="stack-chip">
              {{ tech }}
            </li>
          </ul>
          <p class="project-highlight">{{ project.highlight }}</p>
          <a
            v-if="project.github"
            class="project-link"
            :href="project.github"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>View on GitHub</span>
            <span class="project-link-arrow" aria-hidden="true">↗</span>
          </a>
        </article>
      </div>
    </section>
  </div>
</template>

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

/* Museum-grade optical frosted glass README drawer */
.outpost-readme {
  position: absolute;
  z-index: 3;
  top: clamp(68px, 10.5svh, 108px);
  right: var(--gutter);
  bottom: clamp(18px, 4svh, 40px);
  display: flex;
  flex-direction: column;
  width: min(564px, 50vw);
  border: 1px solid rgba(255, 208, 178, 0.24);
  border-radius: 22px;
  background:
    radial-gradient(240px 44px at 14% 0%, rgba(255, 218, 190, 0.16), transparent 72%),
    radial-gradient(ellipse 75% 42% at 100% 0%, rgba(255, 172, 134, 0.1), transparent 64%),
    linear-gradient(
      160deg,
      rgba(24, 16, 26, 0.78) 0%,
      rgba(20, 14, 21, 0.72) 52%,
      rgba(31, 18, 21, 0.8) 100%
    );
  -webkit-backdrop-filter: blur(22px) saturate(1.18);
  backdrop-filter: blur(22px) saturate(1.18);
  box-shadow:
    0 28px 92px rgba(7, 4, 10, 0.68),
    0 0 1px rgba(255, 220, 196, 0.3),
    inset 0 1px 0 rgba(255, 224, 202, 0.24),
    inset 0 -1px 0 rgba(255, 190, 158, 0.08);
  overflow: hidden;
  isolation: isolate;
  pointer-events: auto;
  animation: readme-arrival 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.outpost-readme::before {
  content: '';
  position: absolute;
  inset: 0 24px auto;
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 226, 204, 0.54) 24%,
    rgba(255, 240, 228, 0.72) 50%,
    rgba(255, 214, 184, 0.42) 78%,
    transparent 100%
  );
  pointer-events: none;
  z-index: 2;
}

.outpost-readme::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0.03;
  mix-blend-mode: overlay;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.88' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}

@keyframes readme-arrival {
  from { opacity: 0; transform: translateX(18px); }
  to { opacity: 1; transform: translateX(0); }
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
  border-radius: 999px;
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
  gap: 7px;
  margin-top: 6px;
}

.readme-index a {
  display: inline-flex;
  align-items: center;
  padding: 5px 12px;
  border: 1px solid rgba(255, 211, 185, 0.16);
  border-radius: 999px;
  background: rgba(255, 211, 185, 0.045);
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

.readme-index a:hover {
  border-color: rgba(255, 211, 185, 0.44);
  background: rgba(255, 211, 185, 0.11);
  color: #fff;
}

.readme-index a[aria-current="location"] {
  border-color: rgba(255, 196, 167, 0.68);
  background: rgba(255, 184, 146, 0.16);
  color: #fff6f0;
  box-shadow:
    0 0 16px rgba(255, 176, 134, 0.24),
    inset 0 1px 0 rgba(255, 232, 216, 0.24);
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

.readme-intro {
  margin: 14px 0 16px;
  color: rgba(238, 219, 212, 0.86);
  font: 15px/1.68 var(--font-article);
}

.readme-project {
  position: relative;
  margin-top: 12px;
  padding: 18px 18px 18px 20px;
  border: 1px solid rgba(255, 215, 190, 0.12);
  border-radius: 14px;
  background: rgba(255, 216, 192, 0.025);
  transition: border-color 220ms ease, background-color 220ms ease, box-shadow 220ms ease;
}

.readme-project.is-selected {
  border-color: rgba(255, 200, 170, 0.3);
  background: linear-gradient(
    135deg,
    rgba(255, 186, 148, 0.11) 0%,
    rgba(255, 166, 126, 0.04) 64%,
    rgba(255, 188, 152, 0.06) 100%
  );
  box-shadow:
    0 12px 32px rgba(9, 4, 12, 0.28),
    inset 0 1px 0 rgba(255, 228, 210, 0.14);
}

.readme-project.is-selected::before {
  content: '';
  position: absolute;
  left: 0;
  top: 14px;
  bottom: 14px;
  width: 2px;
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(255, 218, 190, 0.96), rgba(255, 162, 122, 0.72));
  box-shadow: 0 0 12px rgba(255, 178, 138, 0.7);
}

.project-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.readme-project h2 {
  margin: 0;
  color: #fff4ee;
  font: 500 30px/1.12 var(--font-display);
}

.readme-project.is-selected h2 {
  color: #ffc8ab;
}

.project-station {
  color: rgba(235, 200, 182, 0.68);
  font: italic 12.5px/1.2 var(--font-ui);
}

.readme-project p {
  margin: 10px 0 0;
  color: #ebdad4;
  font: 15.5px/1.66 var(--font-article);
}

.project-highlight {
  color: rgba(236, 218, 212, 0.88);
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
  border: 1px solid rgba(255, 206, 178, 0.2);
  border-radius: 999px;
  background: rgba(255, 200, 168, 0.075);
  color: #f3c6ac;
  font: 11.5px/1.35 var(--mono);
  letter-spacing: 0.03em;
}

.readme-project.is-selected .stack-chip {
  border-color: rgba(255, 206, 178, 0.32);
  background: rgba(255, 196, 162, 0.11);
  color: #ffd8c2;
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

  .outpost-readme {
    right: clamp(14px, 4vw, var(--gutter));
    width: min(540px, calc(100% - clamp(14px, 4vw, var(--gutter)) * 2));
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

@media (max-width: 480px) {
  .outpost-readme {
    border-radius: 18px;
  }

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

  .readme-project {
    padding: 14px 14px 14px 16px;
  }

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
  .outpost-readme {
    animation: none;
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
  .readme-close,
  .readme-index a,
  .readme-project,
  .project-link,
  .project-link-arrow,
  .outpost-target {
    transition: none;
  }
}
</style>
