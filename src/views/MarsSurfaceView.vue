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

onMounted(() => window.addEventListener('keydown', handleEscape));
onBeforeUnmount(() => {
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
          :class="`target-${id}`"
          :data-target="id"
          :style="point ? { '--target-x': `${point.x}px`, '--target-y': `${point.y}px` } : undefined"
          @mouseenter="hoveredStation = id"
          @mouseleave="clearHover(id)"
          @focus="focusedStation = id"
          @blur="clearFocus(id)"
          @click="lastTarget = $event.currentTarget as HTMLElement"
        >
          <span class="target-frame" aria-hidden="true" />
          <span class="target-caption">
            <span class="target-label-row">
              <span class="target-pip" aria-hidden="true" />
              <strong>{{ label }}</strong>
              <span v-if="id === 'shuttle'" class="target-return-icon" aria-hidden="true">↗</span>
            </span>
            <small v-if="equipment">{{ equipment }}</small>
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
  border-radius: 6px;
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
  opacity: 0.32;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--marker-ink) 72%, transparent));
  transition:
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms ease,
    filter 220ms ease;
}

.outpost-target:is(:hover, :focus-visible) {
  color: #fff;
  z-index: 2;
}

.outpost-target:is(:hover, :focus-visible) .target-frame {
  opacity: 1;
  transform: scale(0.86);
  filter:
    drop-shadow(0 0 6px var(--marker-ink))
    drop-shadow(0 0 12px color-mix(in srgb, var(--marker-ink) 52%, transparent));
}

.target-pulseim:is(:hover, :focus-visible)::before,
.target-pulseim:is(:hover, :focus-visible)::after {
  content: '';
  position: absolute;
  top: -16px;
  width: 46px;
  height: 22px;
  border-top: 1.5px solid var(--marker-ink);
  border-radius: 50%;
  pointer-events: none;
  filter: drop-shadow(0 0 5px color-mix(in srgb, var(--marker-ink) 75%, transparent));
  animation: dish-signal 1.3s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}

.target-pulseim:is(:hover, :focus-visible)::after {
  animation-delay: 0.44s;
}

@keyframes dish-signal {
  0% { opacity: 0; transform: translateY(10px) scale(0.68); }
  28% { opacity: 0.92; }
  100% { opacity: 0; transform: translateY(-12px) scale(1.36); }
}

.target-caption {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 50%;
  transform: translateX(-50%);
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 211, 182, 0.22);
  background: linear-gradient(180deg, rgba(21, 14, 24, 0.68), rgba(14, 9, 17, 0.58));
  -webkit-backdrop-filter: blur(8px) saturate(1.12);
  backdrop-filter: blur(8px) saturate(1.12);
  box-shadow:
    0 8px 24px rgba(8, 5, 11, 0.44),
    inset 0 1px 0 rgba(255, 224, 200, 0.14);
  text-shadow: 0 1px 4px rgba(10, 6, 12, 0.9);
  text-align: center;
  white-space: nowrap;
  transition:
    border-color 200ms ease,
    background-color 200ms ease,
    box-shadow 220ms ease,
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    color 180ms ease;
}

.target-terminal .target-caption {
  top: calc(100% + 10px);
  bottom: auto;
}

.target-pulseim .target-caption {
  bottom: calc(100% + 16px);
}

.target-onegate .target-caption {
  bottom: calc(100% + 16px);
}

.target-shuttle .target-caption {
  border-color: rgba(255, 220, 179, 0.3);
}

.outpost-target:is(:hover, :focus-visible) .target-caption {
  border-color: color-mix(in srgb, var(--marker-ink) 78%, transparent);
  background: linear-gradient(180deg, rgba(26, 17, 29, 0.84), rgba(16, 11, 20, 0.78));
  box-shadow:
    0 10px 28px rgba(7, 4, 10, 0.56),
    0 0 18px color-mix(in srgb, var(--marker-ink) 24%, transparent),
    inset 0 1px 0 color-mix(in srgb, var(--marker-ink) 36%, transparent);
  transform: translateX(-50%) translateY(-2px);
}

.target-terminal:is(:hover, :focus-visible) .target-caption {
  transform: translateX(-50%) translateY(2px);
}

.target-label-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.target-pip {
  flex-shrink: 0;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--marker-ink);
  box-shadow: 0 0 7px color-mix(in srgb, var(--marker-ink) 80%, transparent);
  opacity: 0.82;
  transition: transform 200ms ease, opacity 180ms ease, box-shadow 200ms ease;
}

.target-shuttle .target-pip {
  width: 6.5px;
  height: 6.5px;
  background: transparent;
  border: 1.25px solid var(--marker-ink);
}

.outpost-target:is(:hover, :focus-visible) .target-pip {
  opacity: 1;
  transform: scale(1.18);
  box-shadow: 0 0 10px var(--marker-ink);
}

.target-caption strong {
  color: #fff5ef;
  font: 500 14.5px/1.18 var(--font-ui);
  letter-spacing: 0.015em;
  transition: color 180ms ease;
}

.outpost-target:is(:hover, :focus-visible) .target-caption strong {
  color: var(--marker-ink);
}

.target-return-icon {
  display: inline-block;
  color: var(--marker-ink);
  font: 500 12.5px/1 var(--mono);
  opacity: 0.85;
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}

.target-shuttle:is(:hover, :focus-visible) .target-return-icon {
  opacity: 1;
  transform: translate(2px, -2px);
}

.target-caption small {
  color: rgba(235, 204, 188, 0.78);
  font: italic 11.5px/1.18 var(--font-ui);
  letter-spacing: 0.02em;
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

  .outpost-target:is(:hover, :focus-visible) {
    border-color: color-mix(in srgb, var(--marker-ink) 78%, transparent);
    background: linear-gradient(180deg, rgba(30, 19, 32, 0.9), rgba(19, 12, 22, 0.86));
    box-shadow:
      0 8px 20px rgba(8, 4, 10, 0.45),
      0 0 14px color-mix(in srgb, var(--marker-ink) 20%, transparent),
      inset 0 1px 0 color-mix(in srgb, var(--marker-ink) 32%, transparent);
  }

  .target-frame,
  .target-pulseim:is(:hover, :focus-visible)::before,
  .target-pulseim:is(:hover, :focus-visible)::after,
  .target-pip {
    display: none;
  }

  .target-caption,
  .target-terminal .target-caption,
  .target-pulseim .target-caption,
  .target-onegate .target-caption,
  .target-shuttle .target-caption {
    position: static;
    transform: none;
    padding: 4px;
    border: 0;
    border-radius: 0;
    background: transparent;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    box-shadow: none;
    white-space: nowrap;
  }

  .outpost-target:is(:hover, :focus-visible) .target-caption,
  .target-terminal:is(:hover, :focus-visible) .target-caption {
    border-color: transparent;
    background: transparent;
    box-shadow: none;
    transform: none;
  }

  .target-label-row {
    gap: 5px;
  }

  .target-caption strong {
    font-size: 13px;
    white-space: nowrap;
  }

  .target-caption small {
    display: none;
  }

  .outpost-readme {
    right: clamp(14px, 4vw, var(--gutter));
    width: min(540px, calc(100% - clamp(14px, 4vw, var(--gutter)) * 2));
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
  .outpost-readme,
  .target-pulseim::before,
  .target-pulseim::after {
    animation: none;
  }

  .target-frame,
  .target-caption,
  .target-pip,
  .target-caption strong,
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
