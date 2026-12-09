<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from 'vue';
import { useRoute } from 'vue-router';
import { WORLDS, type WorldKey } from '@/config/worlds';
import SpaceCanvas from '@/components/SpaceCanvas.vue';
import TopBar from '@/components/TopBar.vue';
import OrbitalRail from '@/components/OrbitalRail.vue';
import MarsBeacon from '@/components/MarsBeacon.vue';
import SolarClockControl from '@/components/SolarClockControl.vue';
import StarMapDialog from '@/components/StarMapDialog.vue';
import ArrivalBanner from '@/components/ArrivalBanner.vue';
import EarthHomeView from '@/views/EarthHomeView.vue';
import MoonLabView from '@/views/MoonLabView.vue';
import MarsNotesView from '@/views/MarsNotesView.vue';
import SaturnTokensView from '@/views/SaturnTokensView.vue';
import { useFlight } from '@/composables/useFlight';

const route = useRoute();
const {
  currentWorld,
  isFlying,
  isStarMapOpen,
  sceneReady,
  sceneError,
  transitAu,
  earthDragState,
  setWorld,
} = useFlight();

const VIEW_MAP: Record<WorldKey, Component> = {
  earth: EarthHomeView,
  moon: MoonLabView,
  mars: MarsNotesView,
  saturn: SaturnTokensView,
};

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

onBeforeUnmount(clearSwapTimer);

const activeView = computed(() => VIEW_MAP[renderedWorld.value]);
const activeWorldMeta = computed(() => WORLDS[currentWorld.value]);

const plateLocationText = computed(() =>
  isFlying.value ? `En Route · ${activeWorldMeta.value.name}` : activeWorldMeta.value.name,
);

const plateCatalogText = computed(() => {
  if (isFlying.value) return `${transitAu.value.toFixed(2)} AU`;
  if (activeWorldMeta.value.key === 'moon') return 'EARTH SATELLITE';
  return `${activeWorldMeta.value.au.toFixed(2)} AU`;
});
</script>

<template>
  <SpaceCanvas />
  <div
    class="page-shell"
    :data-flying="String(isFlying)"
    :data-earth-drag="earthDragState || undefined"
    :class="{ 'is-map-open': isStarMapOpen }"
  >
    <TopBar class="shell-fg" />

    <main class="content-slot shell-fg">
      <div class="identity">
        <div class="world-plate" :class="{ 'is-flying': isFlying }">
          <span id="location-name">{{ plateLocationText }}</span>
          <span class="catalog">{{ plateCatalogText }}</span>
        </div>

        <div class="view-body" :class="{ 'is-flying': isFlying }">
          <component :is="activeView" :slug="renderedSlug" />
        </div>
      </div>

      <p v-if="sceneError" class="status-msg" role="status">{{ sceneError }}</p>
      <p v-else-if="!sceneReady" class="status-msg" role="status">Loading planetary scene…</p>
    </main>

    <OrbitalRail class="shell-fg" />
    <SolarClockControl class="shell-fg" />
    <MarsBeacon class="shell-fg" />

    <footer class="site-footer shell-fg">
      <span>
        Planetary textures by
        <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">Solar System Scope</a>
        ·
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
      </span>
    </footer>

    <ArrivalBanner class="shell-fg" />
    <StarMapDialog />
  </div>
</template>

<style scoped>
.page-shell {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100svh;
  padding: 24px var(--gutter) 22px;
}

.page-shell[data-earth-drag="ready"] {
  cursor: grab;
}

.page-shell[data-earth-drag="active"] {
  cursor: grabbing;
  user-select: none;
}

.page-shell > header.shell-fg,
.page-shell > main.shell-fg,
.page-shell > footer.shell-fg {
  transition: opacity 240ms ease;
}

.page-shell.is-map-open .shell-fg {
  opacity: 0 !important;
  pointer-events: none !important;
}

@media (prefers-reduced-motion: reduce) {
  .page-shell > header.shell-fg,
  .page-shell > main.shell-fg,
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

.identity {
  text-shadow: 0 2px 18px #04070e;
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
  .view-body {
    transition: none;
  }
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
}
</style>
