<script setup lang="ts">
import { defineAsyncComponent, defineComponent, h, computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, type Component } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { WORLDS, type WorldKey } from '@/config/worlds';
import SpaceCanvas from '@/components/SpaceCanvas.vue';
import TopBar from '@/components/TopBar.vue';
import ObservatoryHud from '@/components/ObservatoryHud.vue';
import OrbitalRail from '@/components/OrbitalRail.vue';
import SolarClockControl from '@/components/SolarClockControl.vue';
import LunarPhaseControl from '@/components/LunarPhaseControl.vue';
import StarMapDialog from '@/components/StarMapDialog.vue';
import ArrivalBanner from '@/components/ArrivalBanner.vue';
import EarthHomeView from '@/views/EarthHomeView.vue';
import LunarSurveyView from '@/views/LunarSurveyView.vue';
import MoonLabView from '@/views/MoonLabView.vue';
import MarsNotesView from '@/views/MarsNotesView.vue';
import SaturnTokensView from '@/views/SaturnTokensView.vue';
import { useFlight } from '@/composables/useFlight';
import { useHud } from '@/composables/useHud';
import { useOrbitalView } from '@/composables/useOrbitalView';
import UranusAboutView from '@/views/UranusAboutView.vue';
import { getLunarLab, isLunarLabId, type LunarLabId } from '@/data/lunarLabs';
import type { MarsScreenStationId, MarsStationFocusState, MarsTargetId } from '@/data/marsProjects';
import type { MarsTargetPoint, MarsTerminalQuad } from '@/scene/MarsOutpostScene';
import type { MarsSurfacePhase } from '@/scene/SolarEngine';
import type { PlotFrame } from '@/data/telemetryPlot';

const telemetryPlot = shallowRef<PlotFrame | null>(null);
const SaturnDashboard = defineAsyncComponent(() => import('@/views/SaturnDashboard.vue'));
const route = useRoute();
const router = useRouter();
const marsOutpostError = ref<string | null>(null);
const marsViewError = ref<string | null>(null);
const marsRetryNonce = ref(0);
const marsViewKey = ref(0);

const MarsSurfaceErrorCard = defineComponent({
  name: 'MarsSurfaceErrorCard',
  setup() {
    return () =>
      h('section', { class: 'mars-load-error', role: 'alert' }, [
        h('p', { class: 'mars-load-error-eyebrow' }, 'MARS · JEZERO OUTPOST'),
        h('h2', '前哨站终端未能加载'),
        h('p', { class: 'mars-load-error-copy' }, marsViewError.value ?? '网络或资源暂时不可用，请重试或返回火星轨道。'),
        h('div', { class: 'mars-load-error-actions' }, [
          h(
            'button',
            {
              type: 'button',
              class: 'mars-load-btn is-primary',
              onClick: retryMarsSurface,
            },
            '重新加载',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'mars-load-btn',
              onClick: () => void router.push('/mars'),
            },
            '返回轨道',
          ),
        ]),
      ]);
  },
});

let marsSurfaceModulePromise: Promise<typeof import('@/views/MarsSurfaceView.vue')> | null = null;
function loadMarsSurfaceView() {
  if (!marsSurfaceModulePromise) {
    marsSurfaceModulePromise = import('@/views/MarsSurfaceView.vue')
      .then((mod) => {
        marsViewError.value = null;
        return mod;
      })
      .catch((err) => {
        marsSurfaceModulePromise = null;
        throw err;
      });
  }
  return marsSurfaceModulePromise;
}
const MarsSurfaceView = defineAsyncComponent({
  loader: loadMarsSurfaceView,
  errorComponent: MarsSurfaceErrorCard,
  delay: 180,
  timeout: 12000,
  onError(_error, retry, fail, attempts) {
    if (attempts <= 2) {
      window.setTimeout(retry, 750 * attempts);
    } else {
      marsViewError.value = '终端界面分包加载失败，请重试或返回火星轨道。';
      fail();
    }
  },
});

function retryMarsSurface() {
  marsOutpostError.value = null;
  marsViewError.value = null;
  marsSurfaceModulePromise = null;
  marsRetryNonce.value += 1;
  marsViewKey.value += 1;
  void loadMarsSurfaceView().catch(() => {});
}
const { closeDetail } = useOrbitalView();
const { hudMode, cycleHudMode } = useHud();
const isHudClean = computed(() => hudMode.value === 'clean');
const {
  currentWorld,
  isFlying,
  isDetailView,
  isStarMapOpen,
  sceneReady,
  sceneError,
  transitAu,
  earthDragState,
  setWorld,
} = useFlight();

const useTextureSaturn =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('saturn') === 'texture';
const isProceduralWorld = computed(
  () => renderedWorld.value === 'uranus' || (renderedWorld.value === 'saturn' && !useTextureSaturn),
);

const VIEW_MAP: Record<WorldKey, Component> = {
  earth: EarthHomeView,
  moon: MoonLabView,
  mars: MarsNotesView,
  saturn: SaturnTokensView,
  uranus: UranusAboutView,
};

watch(() => route.meta.detail, (detail) => {
  isDetailView.value = detail === true;
  if (route.meta.title) document.title = route.meta.title;
}, { immediate: true, flush: 'sync' });

// 三幕转场关键状态：起飞时先保留旧页面内容让其 320ms 柔和淡出，待完全透明后再静默切换到目标页面组件
const renderedWorld = ref<WorldKey>(route.meta.world ?? 'earth');
const renderedSlug = ref<string | null>(
  typeof route.params.slug === 'string' ? route.params.slug : null,
);
let swapTimer: number | null = null;

function clearSwapTimer() {
  if (swapTimer !== null) {
    window.clearTimeout(swapTimer);
    swapTimer = null;
  }
}

watch(
  () => [route.meta.world, route.params.slug] as const,
  async ([nextWorld, rawSlug]) => {
    const world: WorldKey = nextWorld ?? 'earth';
    const slug = typeof rawSlug === 'string' ? rawSlug : null;
    setWorld(world);
    if (route.meta.title) document.title = route.meta.title;

    clearSwapTimer();
    await nextTick();

    if (isFlying.value) {
      swapTimer = window.setTimeout(() => {
        renderedWorld.value = world;
        renderedSlug.value = slug;
        swapTimer = null;
      }, 340);
    } else {
      renderedWorld.value = world;
      renderedSlug.value = slug;
    }
  },
  { immediate: true },
);

watch(isFlying, (flying) => {
  if (!flying) {
    clearSwapTimer();
    renderedWorld.value = currentWorld.value;
    renderedSlug.value = typeof route.params.slug === 'string' ? route.params.slug : null;
  }
});

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function handleDetailEscape(event: KeyboardEvent) {
  if (event.defaultPrevented || event.key !== 'Escape' || !isDetailView.value || isStarMapOpen.value ||
      document.querySelector('dialog.star-map[open]')) return;
  closeDetail();
}

function handleHudShortcut(event: KeyboardEvent) {
  if (event.code !== 'KeyH' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
  if (isEditableTarget(event.target)) return;
  if (isStarMapOpen.value || document.querySelector('dialog.star-map[open]')) return;
  cycleHudMode();
}

onMounted(() => {
  window.addEventListener('keydown', handleDetailEscape);
  window.addEventListener('keydown', handleHudShortcut);
});
onBeforeUnmount(() => {
  clearSwapTimer();
  window.removeEventListener('keydown', handleDetailEscape);
  window.removeEventListener('keydown', handleHudShortcut);
});

const activeView = computed(() => VIEW_MAP[renderedWorld.value]);
const activeWorldMeta = computed(() => WORLDS[currentWorld.value]);
const showDetail = computed(() => isDetailView.value && !isFlying.value && renderedWorld.value === currentWorld.value);
const showTelemetry = computed(() => showDetail.value && currentWorld.value === 'saturn');
watch(showTelemetry, active => { if (!active) telemetryPlot.value = null; });
const activeLunarSurvey = computed<LunarLabId | null>(() => {
  if (!showDetail.value || currentWorld.value !== 'moon') return null;
  const raw = route.hash.replace(/^#/, '');
  return isLunarLabId(raw) ? raw : 'terminator';
});
const lastLunarSurvey = ref<LunarLabId>('terminator');
watch(activeLunarSurvey, (site) => {
  if (site) lastLunarSurvey.value = site;
}, { immediate: true });
const [terminatorSunControl, terminatorScatterControl] = getLunarLab('terminator').controls;
const terminatorParams = ref<{ sunAngle: number; scatter: number }>({
  sunAngle: terminatorSunControl.defaultValue,
  scatter: terminatorScatterControl.defaultValue,
});
const surveyZoom = ref(0);
const nebulaSpeed = ref(1);
const proceduralSky = new URLSearchParams(window.location.search).get('nebula') !== 'texture';
const marsTargets = ref<MarsTargetPoint[]>([]);
const marsScreenProjection = shallowRef<{ quad: MarsTerminalQuad; station: MarsScreenStationId; valid: boolean } | null>(null);
const marsStationFocus = ref<MarsStationFocusState>({ station: 'terminal', progress: 0 });
const marsHoveredStation = ref<MarsTargetId | null>(null);
const marsPhase = ref<MarsSurfacePhase>('orbit');
const requestMarsSurface = computed(() =>
  Boolean(route.meta.marsSurface) && currentWorld.value === 'mars' &&
  renderedWorld.value === 'mars' && sceneReady.value && !isFlying.value,
);
const showMarsSurface = computed(() => requestMarsSurface.value && marsPhase.value === 'surface');
const showOrbitUi = computed(() => !requestMarsSurface.value && marsPhase.value === 'orbit');

// Prefetch Mars surface CRT view chunk & CSS when flying toward or entering Mars (keeps Earth initial load lean).
watch(
  [currentWorld, requestMarsSurface],
  ([world, surface]) => {
    if (world === 'mars' || surface) {
      void loadMarsSurfaceView().catch(() => {});
    } else {
      marsOutpostError.value = null;
      if (marsViewError.value) {
        marsViewError.value = null;
        marsSurfaceModulePromise = null;
        marsViewKey.value += 1;
      }
    }
  },
  { immediate: true },
);

watch(showMarsSurface, (visible) => {
  if (!visible) marsHoveredStation.value = null;
});

const plateLocationText = computed(() =>
  isFlying.value ? `En Route · ${activeWorldMeta.value.name}` : activeWorldMeta.value.name,
);

const plateCatalogText = computed(() => {
  if (isFlying.value) return `${transitAu.value.toFixed(2)} AU`;
  if (activeWorldMeta.value.key === 'moon') return '384,400 KM';
  return `${activeWorldMeta.value.au.toFixed(2)} AU`;
});
</script>

<template>
  <SpaceCanvas
    :nebula-speed="nebulaSpeed"
    :plot="showTelemetry && !isHudClean && !isStarMapOpen ? telemetryPlot : null"
    :survey-site="activeLunarSurvey"
    :terminator-params="terminatorParams"
    @survey-zoom="surveyZoom = $event"
    :mars-surface="requestMarsSurface"
    :mars-hovered-station="marsHoveredStation"
    :mars-station-focus="marsStationFocus"
    :mars-retry-nonce="marsRetryNonce"
    @mars-targets="marsTargets = $event"
    @mars-screen-projection="marsScreenProjection = $event"
    @mars-phase="marsPhase = $event"
    @mars-error="marsOutpostError = $event"
  />
  <div
    class="page-shell"
    :data-flying="String(isFlying)"
    :data-mars-phase="marsPhase"
    :data-earth-drag="earthDragState || undefined"
    :class="{
      'is-map-open': isStarMapOpen,
      'is-detail': showDetail || surveyZoom > 0,
      'is-hud-clean': isHudClean,
      'is-saturn': currentWorld === 'saturn',
    }"
  >
    <ObservatoryHud v-show="showOrbitUi" class="shell-fg" />
    <TopBar
      v-model:nebula-speed="nebulaSpeed"
      :show-nebula="proceduralSky && showOrbitUi && !showDetail && !isHudClean"
      class="shell-fg"
    />

    <main v-show="showOrbitUi" class="content-slot shell-fg" :inert="isHudClean">
      <div class="identity" :inert="showDetail || surveyZoom > 0">
        <div class="world-plate" :class="{ 'is-flying': isFlying }">
          <span id="location-name">{{ plateLocationText }}</span>
          <span class="catalog">{{ plateCatalogText }}</span>
        </div>

        <div class="view-body" :class="{ 'is-flying': isFlying }">
          <component :is="activeView" :slug="renderedSlug" />
        </div>
      </div>

      <p v-if="sceneError && !showTelemetry" class="status-msg" role="status">{{ sceneError }}</p>
      <p v-else-if="!sceneReady && !showTelemetry" class="status-msg" role="status">Loading planetary scene…</p>
    </main>

    <section v-if="requestMarsSurface && marsOutpostError" class="mars-load-error shell-fg" role="alert">
      <p class="mars-load-error-eyebrow">MARS · JEZERO OUTPOST</p>
      <h2>前哨站场景未能加载</h2>
      <p class="mars-load-error-copy">{{ marsOutpostError }}</p>
      <div class="mars-load-error-actions">
        <button type="button" class="mars-load-btn is-primary" @click="retryMarsSurface">重新加载</button>
        <button type="button" class="mars-load-btn" @click="router.push('/mars')">返回轨道</button>
      </div>
    </section>

    <MarsSurfaceView
      v-else-if="showMarsSurface"
      :key="marsViewKey"
      class="shell-fg"
      :targets="marsTargets"
      :screen-projection="marsScreenProjection"
      :inert="isHudClean"
      @station-hover="marsHoveredStation = $event"
      @station-focus="marsStationFocus = $event"
    />

    <LunarSurveyView
      v-if="activeLunarSurvey || (surveyZoom > 0 && !showDetail && !isFlying)"
      :site="activeLunarSurvey ?? lastLunarSurvey"
      :zoom="surveyZoom"
      :terminator-params="terminatorParams"
      :inert="isHudClean || !activeLunarSurvey"
      v-show="!isHudClean"
      @update:terminator-params="terminatorParams = $event"
    />
    <Transition name="telemetry">
      <SaturnDashboard @plot="telemetryPlot = $event" v-if="showTelemetry" class="shell-fg" :inert="isHudClean || isStarMapOpen" v-show="!isHudClean" />
    </Transition>
    <Transition name="orbit-detail" type="animation" appear>
      <main v-if="showDetail && !activeLunarSurvey && !showTelemetry" class="orbit-detail shell-fg" :inert="isHudClean">
        <component :is="activeView" detail :slug="renderedSlug" />
      </main>
    </Transition>
    <OrbitalRail v-show="showOrbitUi" class="shell-fg detail-hide" :inert="showDetail || surveyZoom > 0 || isHudClean" />
    <SolarClockControl :show-orbit-ui="showOrbitUi" class="shell-fg" :inert="isHudClean" />
    <LunarPhaseControl :show-orbit-ui="showOrbitUi" class="shell-fg detail-hide" :inert="showDetail || surveyZoom > 0 || isHudClean" />

    <footer v-show="showOrbitUi" class="site-footer shell-fg detail-hide" :inert="showDetail || surveyZoom > 0 || isHudClean">
      <span v-if="isProceduralWorld">Procedural GLSL atmosphere · 0 KB surface textures</span>
      <span v-else>
        <template v-if="renderedWorld === 'moon'">
          <a href="https://svs.gsfc.nasa.gov/4720/" target="_blank" rel="noreferrer">Lunar maps · NASA SVS</a> ·
        </template>
        <template v-else>Planetary textures by </template>
        <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">Solar System Scope</a>
        ·
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
      </span>
    </footer>

    <ArrivalBanner v-show="showOrbitUi && !showTelemetry" class="shell-fg" />
    <StarMapDialog />
  </div>
</template>

<style scoped>
.telemetry-leave-active { transition: opacity 240ms ease !important; pointer-events: none; }
.telemetry-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .telemetry-leave-active { transition: none !important; }
}
.page-shell {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100svh;
  padding: 24px var(--gutter) 22px;
}

.mars-load-error {
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 8;
  width: min(90vw, 420px);
  padding: 22px 24px;
  transform: translate(-50%, -50%);
  border: 1px solid rgba(255, 192, 148, 0.34);
  border-radius: 12px;
  background: rgba(14, 10, 13, 0.86);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  box-shadow: 0 24px 56px rgba(4, 3, 8, 0.56);
  color: #fff2ea;
}

.mars-load-error :deep(.mars-load-error-eyebrow),
.mars-load-error-eyebrow {
  margin: 0;
  color: rgba(255, 198, 160, 0.78);
  font: 11px/1.3 var(--mono);
  letter-spacing: 0.14em;
}

.mars-load-error :deep(h2),
.mars-load-error h2 {
  margin: 8px 0 0;
  font: 500 22px/1.25 var(--font-display);
}

.mars-load-error :deep(.mars-load-error-copy),
.mars-load-error-copy {
  margin: 10px 0 0;
  color: rgba(244, 229, 220, 0.86);
  font: 14px/1.6 var(--font-ui);
}

.mars-load-error :deep(.mars-load-error-actions),
.mars-load-error-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}

.mars-load-error :deep(.mars-load-btn),
.mars-load-btn {
  padding: 8px 16px;
  border: 1px solid rgba(255, 206, 178, 0.34);
  border-radius: 6px;
  background: rgba(255, 206, 178, 0.08);
  color: #ffe8d8;
  font: 500 13.5px/1.2 var(--font-ui);
  cursor: pointer;
}

.mars-load-error :deep(.mars-load-btn.is-primary),
.mars-load-btn.is-primary {
  border-color: rgba(255, 184, 120, 0.76);
  background: rgba(255, 178, 102, 0.2);
  color: #fff;
}

.mars-load-error :deep(.mars-load-btn:focus-visible),
.mars-load-btn:focus-visible {
  outline: 2px solid #ffb878;
  outline-offset: 2px;
}

:global(:root[data-planet="uranus"]) .page-shell,
:global(:root[data-planet="moon"]) .page-shell { touch-action: pan-y; }

.page-shell[data-earth-drag="ready"] {
  cursor: grab;
}

.page-shell[data-earth-drag="active"] {
  cursor: grabbing;
  user-select: none;
}

.page-shell > header.shell-fg,
.page-shell > main.shell-fg,
.page-shell > aside.shell-fg,
.page-shell > div.shell-fg,
.page-shell > button.shell-fg,
.page-shell > footer.shell-fg {
  transition: opacity 240ms ease;
}

.page-shell.is-hud-clean:not(.is-map-open) > main.content-slot,
.page-shell.is-hud-clean:not(.is-map-open) > .orbit-detail,
.page-shell.is-hud-clean:not(.is-map-open) > .rail-wrap,
.page-shell.is-hud-clean:not(.is-map-open) > .solar-ctrl,
.page-shell.is-hud-clean:not(.is-map-open) > .lunar-ctrl,
.page-shell.is-hud-clean:not(.is-map-open) > .mars-surface,
.page-shell.is-hud-clean:not(.is-map-open) > footer.site-footer {
  opacity: 0 !important;
  pointer-events: none !important;
}

.page-shell.is-hud-clean:not(.is-map-open) > header.shell-fg {
  opacity: 0.22;
}

.page-shell.is-saturn.is-hud-clean:not(.is-map-open) > header.shell-fg:not(:hover):not(:focus-within) {
  opacity: 0;
}

.page-shell.is-hud-clean:not(.is-map-open) > header.shell-fg:hover,
.page-shell.is-hud-clean:not(.is-map-open) > header.shell-fg:focus-within {
  opacity: 1;
}

.page-shell.is-map-open .shell-fg {
  opacity: 0 !important;
  pointer-events: none !important;
}

@media (prefers-reduced-motion: reduce) {
  .page-shell > header.shell-fg,
  .page-shell > main.shell-fg,
  .page-shell > aside.shell-fg,
  .page-shell > div.shell-fg,
  .page-shell > button.shell-fg,
  .page-shell > footer.shell-fg {
    transition: none;
  }
}

.content-slot {
  margin-block: 0 auto;
  padding-top: clamp(72px, 18svh, 168px);
  padding-bottom: clamp(118px, 15svh, 156px);
  width: min(100%, 460px);
  max-width: 47vw;
}

@media (min-width: 761px) {
  .is-saturn .content-slot {
    padding-top: clamp(55px, 10svh, 120px);
    width: fit-content;
  }
}

@media (min-width: 761px) and (max-height: 700px) {
  .content-slot {
    padding-top: clamp(48px, 11svh, 84px);
    padding-bottom: clamp(92px, 13svh, 116px);
  }
}

.identity {
  text-shadow: 0 2px 18px #04070e;
}

.identity, .detail-hide {
  transition: opacity 350ms ease, transform 480ms ease;
}

.is-detail .identity {
  opacity: 0;
  transform: translateX(-20px);
}

.is-detail .detail-hide {
  opacity: 0;
  pointer-events: none;
}

.page-shell > .orbit-detail {
  position: fixed;
  z-index: 4;
  inset: 70px 0 0 auto;
  width: 58%;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
  padding: clamp(8px, 2.2svh, 28px) var(--gutter) 0 clamp(22px, 4vw, 66px);
}

.page-shell > .orbit-detail:hover {
  scrollbar-color: color-mix(in srgb, var(--accent) 22%, transparent) transparent;
}

.page-shell > .orbit-detail::-webkit-scrollbar {
  width: 3px;
}

.page-shell > .orbit-detail::-webkit-scrollbar-track {
  background: transparent;
}

.page-shell > .orbit-detail::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: transparent;
}

.page-shell > .orbit-detail:hover::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--accent) 24%, transparent);
}

/* Keep the scroll container alive until the last dossier block has landed or left. */
.orbit-detail-enter-active {
  animation: orbit-detail-enter 720ms both;
}

.orbit-detail-leave-active {
  pointer-events: none;
  animation: orbit-detail-leave 520ms both;
}

@keyframes orbit-detail-enter {
  from { opacity: 0; }
  24%, to { opacity: 1; }
}

@keyframes orbit-detail-leave {
  from, 62% { opacity: 1; }
  to { opacity: 0; }
}

.world-plate {
  display: flex;
  align-items: center;
  gap: 11px;
  margin-bottom: 14px;
  color: var(--accent);
  font: 500 13.5px/1.3 var(--font-ui);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  transition: opacity 220ms ease;
}

.world-plate::before {
  content: "";
  width: 24px;
  height: 1px;
  background: currentColor;
}

.world-plate.is-flying {
  opacity: var(--plate-fly-opacity, 0.78);
  transition: none;
}

.catalog {
  font: 12px/1.3 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.12em;
  opacity: 0.68;
}

.view-body {
  transition: opacity 320ms ease, transform 360ms ease;
}

.view-body.is-flying {
  opacity: 0;
  transform: translateY(-6px);
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .world-plate,
  .view-body,
  .identity,
  .detail-hide,
  .page-shell > .orbit-detail {
    transition: none;
  }

  .orbit-detail-enter-active, .orbit-detail-leave-active { animation: none; }
}

.status-msg {
  margin: 14px 0 0;
  font: italic 13px/1.4 var(--font-ui);
  color: var(--accent);
}

.site-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  font: italic 12.5px/1.3 var(--font-ui);
  color: var(--text-muted);
}

@media (max-width: 760px) {
  .page-shell {
    padding: 16px var(--gutter) 16px;
  }

  .content-slot {
    margin: auto 0 0;
    padding: clamp(220px, 36svh, 315px) 0 14px;
    width: 100%;
    max-width: 100%;
  }

  .site-footer {
    flex-wrap: wrap;
    font-size: 11.5px;
  }

  .page-shell > .orbit-detail {
    inset: 55px 0 0;
    width: 100%;
    padding: clamp(190px, 28svh, 270px) var(--gutter) 0;
    background: linear-gradient(180deg, transparent 14%, #04070ecc 52%, #04070eeb);
  }
}
</style>
