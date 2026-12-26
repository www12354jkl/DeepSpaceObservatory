<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MAIN_PLANETS, WORLDS, type WorldKey } from '@/config/worlds';
import { useFlight } from '@/composables/useFlight';

const router = useRouter();
const { currentWorld, isFlying, sceneReady, marsPreviewHovered, setMarsPreviewHovered } = useFlight();
const earthHover = ref(false);
const moon = WORLDS.moon;

const showDashPreview = computed(
  () =>
    (currentWorld.value === 'earth' && marsPreviewHovered.value) ||
    (currentWorld.value === 'mars' && earthHover.value),
);

function go(key: WorldKey) {
  router.push(WORLDS[key].route);
}

function handleNodeHover(key: WorldKey, hovered: boolean) {
  if (key === 'mars') setMarsPreviewHovered(hovered);
  if (key === 'earth') earthHover.value = hovered;
}
</script>

<template>
  <aside
    class="rail-wrap"
    :class="{ 'is-flying': isFlying }"
    aria-label="Solar System Navigation"
  >
    <button
      type="button"
      class="rail-moon"
      :aria-current="currentWorld === 'moon' ? 'page' : undefined"
      title="Earth Satellite · Projects & Experiments"
      @click="go('moon')"
    >
      <i aria-hidden="true" />
      <span>{{ moon.name }} · {{ moon.section }}</span>
    </button>

    <nav class="rail" :class="{ 'show-dash': showDashPreview }" :style="{ '--planet-count': MAIN_PLANETS.length }" aria-label="Orbital Navigation">
      <button
        v-for="planet in MAIN_PLANETS"
        :key="planet.key"
        type="button"
        class="rail-node"
        :class="['is-' + planet.key]"
        :style="{ '--destination': planet.accent }"
        :disabled="!sceneReady"
        :aria-pressed="currentWorld === planet.key"
        :aria-current="currentWorld === planet.key ? 'page' : undefined"
        @click="go(planet.key)"
        @mouseenter="handleNodeHover(planet.key, true)"
        @mouseleave="handleNodeHover(planet.key, false)"
        @focus="handleNodeHover(planet.key, true)"
        @blur="handleNodeHover(planet.key, false)"
      >
        <svg class="target" viewBox="0 0 42 26" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M10 4H5v5m27-5h5v5M5 17v5h5m27-5v5h-5" />
        </svg>
        <span class="node-name">{{ planet.name }}</span>
        <span class="node-sub">{{ planet.section }}</span>
      </button>
      <span
        v-show="currentWorld !== 'moon' || isFlying"
        class="rail-light"
        aria-hidden="true"
      />
    </nav>
  </aside>
</template>

<style scoped>
.rail-wrap {
  position: fixed;
  left: var(--gutter);
  bottom: clamp(56px, 7svh, 92px);
  z-index: 5;
  width: 400px;
  max-width: calc(100vw - var(--gutter) * 2);
  padding-top: 32px;
  transition: opacity 380ms ease;
}

.rail-wrap.is-flying {
  opacity: 0.42;
}

.rail-moon {
  position: absolute;
  top: 0;
  left: calc(12.5% + 14px);
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 28px;
  padding: 2px 4px;
  color: var(--text-subtle);
  font: italic 12.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.rail-moon[aria-current="page"] {
  color: var(--accent);
}

.rail-moon[aria-current="page"] i {
  border-color: var(--accent);
  background: #edf4ff;
  box-shadow: 0 0 9px 2px var(--accent);
}

.rail-moon::before {
  content: "";
  position: absolute;
  left: -14px;
  top: 13px;
  width: 14px;
  height: 36px;
  border-left: 1px dashed #829bb666;
  border-top: 1px dashed #829bb666;
  border-top-left-radius: 6px;
  pointer-events: none;
}

.rail-moon i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  box-shadow: inset 3px -1px #b8cce3;
  border: 1px solid #9cb4d199;
  background: #141f30;
}

.rail-moon:is(:hover, :focus-visible) { color: #e2efff; }
.rail-moon:is(:hover, :focus-visible) i {
  box-shadow: inset 0 0 0 5px #e8f5ff, 0 0 10px #b8deff99;
}

.rail {
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--planet-count), minmax(0, 1fr));
  width: 100%;
  isolation: isolate;
}

.rail::before,
.rail::after {
  content: "";
  position: absolute;
  top: 18px;
  left: calc(50% / var(--planet-count));
  right: calc(50% / var(--planet-count));
  border-top: 1px solid #7187a36e;
  z-index: -1;
}

.rail::after {
  right: calc(100% - 150% / var(--planet-count));
  border-color: var(--accent);
  border-top-style: dashed;
  opacity: 0;
  transition: opacity 180ms ease;
}

.rail.show-dash::after {
  opacity: 1;
}

.rail-node {
  position: relative;
  display: grid;
  grid-template-rows: 16px auto auto;
  justify-items: center;
  gap: 4px 0;
  min-height: 44px;
  padding: 9px 2px 7px;
  font: 500 14.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  text-align: center;
}

.rail-node::before {
  content: "";
  align-self: center;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--destination) 72%, transparent);
  background: radial-gradient(circle at 30% 24%, color-mix(in srgb, var(--destination) 54%, #112237), #101927 69%);
}
.rail-node.is-mars::before { width: 10px; height: 10px; }
.target {
  position: absolute;
  top: 5px;
  left: 50%;
  width: 42px;
  height: 26px;
  translate: -50% 0;
  color: var(--destination);
  opacity: 0;
  transform: scale(1.42);
  pointer-events: none;
}
.rail-node:is([aria-current], :focus-visible), .rail-node:not(:disabled):hover {
  color: var(--destination);
}
.rail-node[aria-current] .target {
  transform: scale(.9);
  opacity: .74;
}
.rail-node:not(:disabled):is(:hover, :focus-visible) .target {
  transform: scale(1);
  opacity: 1;
  filter: drop-shadow(0 0 3px var(--destination));
}
.rail-node:not(:disabled):is(:hover, :focus-visible)::before {
  box-shadow: 0 0 12px color-mix(in srgb, var(--destination) 58%, transparent);
}
.rail-node:not(:disabled):is(:hover, :focus-visible) .node-sub {
  color: color-mix(in srgb, var(--destination) 68%, white);
}

.rail-node:is(.is-saturn, .is-uranus)::after {
  content: "";
  position: absolute;
  top: 18px;
  left: 50%;
  width: 23px;
  height: 7px;
  border: 1px solid color-mix(in srgb, var(--destination) 72%, transparent);
  border-radius: 50%;
  transform: translate(-50%, -50%) rotate(-18deg);
  pointer-events: none;
}

.rail-node.is-uranus::after {
  width: 20px;
  transform: translate(-50%, -50%) rotate(82deg);
}

.node-sub {
  font: italic 11.5px/1.2 var(--font-ui);
  color: var(--text-subtle);
  letter-spacing: 0.04em;
}

.rail-node[aria-pressed="true"] .node-sub {
  color: var(--text-muted);
}

.rail-light {
  position: absolute;
  top: 18px;
  left: calc(100% * (0.5 + var(--rail-position, 0)) / var(--planet-count));
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #edf7ff;
  box-shadow: 0 0 10px 2px var(--accent);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

@media (prefers-reduced-motion: no-preference) {
  .target { transition: transform .33s cubic-bezier(.19,.83,.27,1), opacity .2s; }
  .rail-node, .rail-moon, .node-sub { transition: color .2s; }
  .rail-node::before, .rail-moon i { transition: box-shadow .24s; }
  .rail-node:active .target { transform: scale(.78); }
}

@media (max-width: 760px) {
  .rail-wrap {
    position: relative;
    left: auto;
    bottom: auto;
    width: min(100%, 400px);
    padding-top: 26px;
    margin-bottom: 10px;
  }
}
</style>
