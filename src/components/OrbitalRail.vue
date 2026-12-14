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
        :disabled="!sceneReady && planet.key !== 'saturn'"
        :aria-pressed="currentWorld === planet.key"
        :aria-current="currentWorld === planet.key ? 'page' : undefined"
        @click="go(planet.key)"
        @mouseenter="handleNodeHover(planet.key, true)"
        @mouseleave="handleNodeHover(planet.key, false)"
        @focus="handleNodeHover(planet.key, true)"
        @blur="handleNodeHover(planet.key, false)"
      >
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
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1px solid #9cb4d199;
  background: #141f30;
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
  width: 10px;
  height: 10px;
  border: 1px solid #9cb4d1;
  border-radius: 50%;
  background: #101927;
}

.rail-node[aria-pressed="true"] {
  color: var(--accent);
}

.rail-node.is-saturn::before {
  border-color: #697887;
}

.rail-node:is(.is-saturn, .is-uranus)[aria-pressed="true"]::before {
  border-color: var(--accent);
  background: #edf7ff;
  box-shadow: 0 0 10px 2px var(--accent);
}

.rail-node:is(.is-saturn, .is-uranus)::after {
  content: "";
  position: absolute;
  top: 18px;
  left: 50%;
  width: 20px;
  height: 6px;
  border: 1px solid #8a95a380;
  border-radius: 50%;
  transform: translate(-50%, -50%) rotate(-18deg);
  pointer-events: none;
}

.rail-node.is-uranus::after {
  border-color: #9cd8dbac;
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
