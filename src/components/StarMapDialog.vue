<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { FEATURED_NOTES } from '@/data/featuredNotes';
import { useFlight } from '@/composables/useFlight';

const router = useRouter();
const route = useRoute();
const dialogRef = ref<HTMLDialogElement | null>(null);
const solarSystemRef = ref<HTMLDivElement | null>(null);
const { currentWorld, isFlying, isStarMapOpen, toggleStarMap } = useFlight();

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let mapFrame = 0;
let previousFrame: number | undefined;
let mapElapsed = 0;
let mapPaused = false;

interface OrbitState {
  body: HTMLElement;
  radius: number;
  phase: number;
  turnRate: number;
}

let orbitStates: OrbitState[] = [];
let moonEl: HTMLElement | null = null;
let marsSatStates: { el: HTMLElement; baseAngle: number }[] = [];

function cacheOrbitElements() {
  const root = solarSystemRef.value;
  if (!root) return;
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
  for (const { body, radius, phase, turnRate } of orbitStates) {
    const angle = phase + mapElapsed * turnRate;
    body.style.left = `${50 + radius * Math.cos(angle)}%`;
    body.style.top = `${50 + radius * Math.sin(angle)}%`;
  }
  if (moonEl) {
    const moonAngle = -0.85 + (mapElapsed * Math.PI) / 4.5;
    moonEl.style.left = `${27 * Math.cos(moonAngle)}px`;
    moonEl.style.top = `${17 * Math.sin(moonAngle)}px`;
  }
  const tilt = (-10 * Math.PI) / 180;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  for (const sat of marsSatStates) {
    const angle = sat.baseAngle + mapElapsed * 0.14;
    const rx = 64 * Math.cos(angle);
    const ry = 41 * Math.sin(angle);
    sat.el.style.left = `${rx * cosT - ry * sinT}px`;
    sat.el.style.top = `${rx * sinT + ry * cosT}px`;
  }
}

function animateMap(time: number) {
  if (!dialogRef.value?.open || motionQuery.matches) return;
  const dt = Math.min((time - (previousFrame ?? time)) / 1000, 0.05);
  previousFrame = time;
  if (!mapPaused) {
    mapElapsed += dt;
    drawMap();
  }
  mapFrame = requestAnimationFrame(animateMap);
}

function updateMapMotion() {
  cancelAnimationFrame(mapFrame);
  previousFrame = undefined;
  if (dialogRef.value?.open && !motionQuery.matches) {
    mapFrame = requestAnimationFrame(animateMap);
  }
}

watch(isStarMapOpen, (open) => {
  const el = dialogRef.value;
  if (!el) return;
  if (open) {
    mapPaused = false;
    if (!el.open) el.showModal();
    cacheOrbitElements();
    drawMap();
    updateMapMotion();
  } else if (el.open) {
    el.close();
    updateMapMotion();
  }
});

function handleClose() {
  toggleStarMap(false);
  updateMapMotion();
}

function go(path: string) {
  toggleStarMap(false);
  router.push(path);
}

function isCurrentLocation(world: string, noteSlug?: string): boolean {
  if (isFlying.value) return false;
  const activeSlug = typeof route.params.slug === 'string' ? route.params.slug : undefined;
  if (noteSlug) return currentWorld.value === 'mars' && activeSlug === noteSlug;
  return currentWorld.value === world && !activeSlug;
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key.toLowerCase() !== 'm' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  toggleStarMap();
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  motionQuery.addEventListener('change', updateMapMotion);
});

onBeforeUnmount(() => {
  cancelAnimationFrame(mapFrame);
  window.removeEventListener('keydown', handleKeydown);
  motionQuery.removeEventListener('change', updateMapMotion);
});
</script>

<template>
  <dialog ref="dialogRef" class="star-map" aria-labelledby="map-title" @close="handleClose">
    <header class="map-header">
      <div>
        <h2 id="map-title">Solar System Atlas</h2>
        <p class="map-subtitle">
          Core worlds anchor the main orbit; Luna circles Earth, and featured notes orbit Mars. Hover to pause.
        </p>
      </div>
      <button type="button" class="map-close" @click="toggleStarMap(false)">Close</button>
    </header>

    <div
      ref="solarSystemRef"
      class="solar-system"
      @pointerenter="mapPaused = true"
      @pointerleave="mapPaused = false"
      @focusin="mapPaused = true"
      @focusout="mapPaused = false"
    >
      <div class="orbit-body orbit-sun" style="--disc: clamp(20px, 3vw, 30px)">
        <span class="map-object">
          <span class="map-disc" aria-hidden="true" />
          <span class="map-label">Sol</span>
        </span>
      </div>

      <div class="orbit is-minor" style="--orbit: 9; --body-color: #b7a798; --disc: 5px" data-phase="220" data-period="22">
        <div class="orbit-body">
          <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Mercury</span></span>
        </div>
      </div>

      <div class="orbit is-minor" style="--orbit: 14; --body-color: #dcb77f; --disc: 6px" data-phase="308" data-period="32">
        <div class="orbit-body">
          <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Venus</span></span>
        </div>
      </div>

      <div class="orbit is-major" style="--orbit: 21; --body-color: #51c3ea; --disc: 13px" data-phase="12" data-period="46">
        <div class="orbit-body">
          <span class="moon-track" aria-hidden="true" />
          <button
            class="map-object"
            type="button"
            aria-label="Earth · Home"
            :aria-current="isCurrentLocation('earth') ? 'location' : undefined"
            @click="go('/')"
          >
            <span class="map-disc" aria-hidden="true" />
            <span class="map-label">Earth<span class="map-role">Home</span></span>
          </button>
          <div class="orbit-body orbit-moon" style="--body-color: #d9e2ef; --disc: 5px">
            <button
              class="map-object"
              type="button"
              aria-label="Luna · Lab"
              :aria-current="isCurrentLocation('moon') ? 'location' : undefined"
              @click="go('/moon')"
            >
              <span class="map-disc" aria-hidden="true" />
              <span class="map-label">Luna · Lab</span>
            </button>
          </div>
        </div>
      </div>

      <div class="orbit is-major" style="--orbit: 29; --body-color: #ff8c73; --disc: 11px" data-phase="164" data-period="62">
        <div class="orbit-body">
          <span class="mars-sat-track" aria-hidden="true" />
          <button
            class="map-object"
            type="button"
            aria-label="Mars · Obsidian Notes"
            :aria-current="isCurrentLocation('mars') ? 'location' : undefined"
            @click="go('/mars')"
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
            style="--body-color: #ffd6b5; --disc: 5px"
          >
            <button
              class="map-object"
              type="button"
              :aria-label="`Featured Note Satellite: ${note.title}`"
              :aria-current="isCurrentLocation('mars', note.slug) ? 'location' : undefined"
              @click="go(`/mars/${note.slug}`)"
            >
              <span class="map-disc" aria-hidden="true" />
              <span class="map-label is-cn">{{ note.shortLabel }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="orbit is-minor" style="--orbit: 34; --body-color: #d89e77; --disc: 12px" data-phase="48" data-period="82">
        <div class="orbit-body">
          <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Jupiter</span></span>
        </div>
      </div>

      <div class="orbit is-major is-planned is-saturn" style="--orbit: 39; --body-color: #e4ce96; --disc: 13px" data-phase="246" data-period="106">
        <div class="orbit-body">
          <button
            class="map-object"
            type="button"
            aria-label="Saturn · Token Telemetry"
            :aria-current="isCurrentLocation('saturn') ? 'location' : undefined"
            @click="go('/saturn')"
          >
            <span class="map-disc" aria-hidden="true" />
            <span class="map-label">Saturn<span class="map-role">Tokens</span></span>
          </button>
        </div>
      </div>

      <div class="orbit is-minor" style="--orbit: 41; --body-color: #9cd8db; --disc: 8px" data-phase="132" data-period="132">
        <div class="orbit-body">
          <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Uranus</span></span>
        </div>
      </div>

      <div class="orbit is-minor" style="--orbit: 44; --body-color: #6e8ee2; --disc: 8px" data-phase="332" data-period="164">
        <div class="orbit-body">
          <span class="map-object"><span class="map-disc" aria-hidden="true" /><span class="map-label">Neptune</span></span>
        </div>
      </div>
    </div>

    <div class="map-footer">
      <div class="map-legend">
        <span><i class="legend-dot active" />Core Worlds</span>
        <span><i class="legend-dot sat" />Mars Note Satellites</span>
        <span><i class="legend-dot planned" />Planned 3D Worlds</span>
      </div>
      <span class="map-shortcut">Press M or Esc to close</span>
    </div>
  </dialog>
</template>

<style scoped>
.star-map {
  width: min(980px, calc(100% - 28px));
  max-height: calc(100svh - 24px);
  padding: clamp(14px, 2.4vw, 28px);
  color: var(--text-primary);
  background: transparent;
  border: 0;
  overflow: visible;
}

.star-map::backdrop {
  background: rgba(4, 7, 14, 0.72);
  backdrop-filter: blur(4px);
}

.map-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  margin-bottom: 6px;
}

h2 {
  margin: 0;
  font: 400 clamp(28px, 3.6vw, 40px)/1.12 var(--font-display);
  letter-spacing: 0.04em;
}

.map-subtitle {
  margin: 5px 0 0;
  font: italic 13.5px/1.4 var(--font-ui);
  color: var(--text-muted);
}

.map-close {
  min-height: 36px;
  padding: 6px 15px;
  border: 1px solid #758aa455;
  border-radius: 999px;
  font: 400 13.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  color: #d6e2f0;
}

.map-close:hover {
  border-color: var(--accent);
  color: #fff;
}

.solar-system {
  position: relative;
  width: 100%;
  aspect-ratio: 1.78;
  min-height: 320px;
  max-height: 68svh;
  margin-block: 8px 12px;
}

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
  border: 1px solid #8ea6c724;
}

.orbit.is-major::before {
  border-color: #9eb7d961;
}

.orbit.is-planned::before {
  border-color: #9eb7d942;
  border-style: dashed;
}

.moon-track {
  width: 54px;
  height: 34px;
  border: 1px solid #a8d9ff55;
}

.mars-sat-track {
  width: 128px;
  height: 82px;
  border: 1px dashed #ffc0a766;
  transform: translate(-50%, -50%) rotate(-10deg);
}

.orbit-body {
  position: absolute;
  width: 0;
  height: 0;
  z-index: 1;
}

.orbit.is-major {
  z-index: 3;
}

.orbit.is-minor {
  z-index: 1;
}

.orbit-sun {
  top: 50%;
  left: 50%;
  z-index: 2;
}

.orbit-moon,
.orbit-note {
  position: absolute;
  z-index: 4;
}

.map-object {
  position: absolute;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  min-height: 40px;
  padding: 0;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  color: #edf4ff;
  text-align: center;
}

button.map-object {
  pointer-events: auto;
}

.map-disc {
  position: relative;
  width: var(--disc, 9px);
  height: var(--disc, 9px);
  border-radius: 50%;
  background: var(--body-color, #d3d9e4);
}

.is-major > .orbit-body > .map-object .map-disc {
  box-shadow: 0 0 12px color-mix(in srgb, var(--body-color), transparent 35%);
}

.is-minor .map-disc {
  opacity: 0.34;
}

.is-minor .map-label {
  opacity: 0.36;
  font-size: 11.5px;
}

.orbit-sun .map-disc {
  background: radial-gradient(circle at 35% 35%, #ffe6a8, #f29d38 82%);
  box-shadow: 0 0 26px #f6a74355;
}

.orbit-sun .map-label {
  opacity: 0.58;
  font-size: 11.5px;
}

.is-saturn .map-disc::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 28px;
  height: 10px;
  border: 1.5px solid #e8d39b99;
  border-radius: 50%;
  transform: translate(-50%, -50%) rotate(-18deg);
}

.is-planned .map-disc {
  opacity: 0.78;
}

.map-label {
  position: absolute;
  top: calc(50% + var(--disc, 9px) / 2 + 5px);
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font: 500 13.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  text-shadow: 0 1px 6px #02050b, 0 0 12px #02050b;
}

.map-label.is-cn {
  font: 400 11.5px/1.25 var(--font-article);
}

.map-role {
  display: block;
  font: italic 11px/1.2 var(--font-ui);
  color: var(--text-muted);
  letter-spacing: 0.04em;
}

.orbit-moon .map-label {
  top: auto;
  bottom: 64%;
  font: italic 11.5px/1.2 var(--font-ui);
  color: #c7d9ee;
}

.orbit-note .map-disc {
  border: 1px solid #ffe4cf;
  box-shadow: 0 0 8px #ffb99766;
}

.orbit-note .map-label {
  color: #ffd7c2;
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

.map-object[aria-current] .map-disc,
button.map-object:hover:not(:disabled) .map-disc,
button.map-object:focus-visible .map-disc {
  outline: 1.5px solid #f0f7ff;
  outline-offset: 4px;
}

button.map-object:hover .map-label {
  color: #fff;
}

.map-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 18px;
  font: 400 12.5px/1.3 var(--font-ui);
  color: var(--text-muted);
}

.map-shortcut {
  font-style: italic;
}

.map-legend {
  display: flex;
  align-items: center;
  gap: 16px;
}

.map-legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.legend-dot.active {
  background: #a8d9ff;
  box-shadow: 0 0 8px #a8d9ff;
}

.legend-dot.sat {
  background: #ffd6b5;
  border: 1px solid #ffe4cf;
}

.legend-dot.planned {
  border: 1px dashed #e4ce96;
}

@media (max-width: 760px) {
  .solar-system {
    aspect-ratio: 1.25;
  }
}
</style>
