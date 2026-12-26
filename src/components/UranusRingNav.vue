<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import { useUranusChapters } from '@/composables/useUranusChapters';
import { profile } from '@/data/profile';
import type { RingProjection, ScreenPoint } from '@/scene/SolarEngine';

const props = defineProps<{ projection: RingProjection; moons: ScreenPoint[] }>();
const { selectedChapter, selectChapter, preview, chapterEvents, clearPreview, anchor, signal } = useUranusChapters();
onBeforeUnmount(clearPreview);
const moon = computed(() => signal.value === null ? undefined : props.moons[signal.value]);

// Project the actual ring normal. The apparent angle changes with the camera.
const axis = computed(() => {
  const { center, pole } = props.projection;
  const angle = Math.atan2(pole.y - center.y, pole.x - center.x);
  const distance = ((anchor.value?.x ?? pole.x) - center.x) / Math.cos(angle);
  return {
    transform: `translate(${center.x} ${center.y}) rotate(${angle * 180 / Math.PI})`,
    visible: Math.cos(angle) > .8,
    // Short viewports can move the heading into the projection.
    extend: anchor.value && center.y + distance * Math.sin(angle) < anchor.value.top - 9,
    distance,
  };
});

const leader = computed(() => {
  const source = props.projection.points[preview.value ?? selectedChapter.value];
  const end = anchor.value;
  if (!source || !end || end.y < 90 || end.x - source.x < 65) return '';
  const start = source.x + 40;
  const elbow = start + Math.min(28, (end.x - start) / 3);
  return `M${start} ${source.y} H${elbow} L${end.x} ${end.y}`;
});
</script>

<template>
  <nav lang="en" aria-label="Chapters on the rings">
    <svg v-if="anchor" width="100%" height="100%" aria-hidden="true">
      <g v-if="axis.visible && selectedChapter === 0" class="axis" :visibility="preview === null ? undefined : 'hidden'" :transform="axis.transform">
        <path :d="`M0 0 H${axis.distance + (axis.extend ? 220 : 0)}`" pathLength="1" />
        <path v-if="axis.extend" :transform="`translate(${axis.distance} 0)`" d="M0 0 V-71 M-3 -64 A64 64 0 0 1 64 -4 M60 -5 h8" />
      </g>
      <path v-if="leader" :key="selectedChapter" :d="leader" pathLength="1"
        class="leader" :class="{ preview: preview !== null }" />
    </svg>
    <button v-for="(point, index) in projection.points" :key="index"
      :aria-label="profile.chapters[index]?.name" :aria-current="index === selectedChapter ? 'true' : undefined"
      :style="{ left: point.x + 'px', top: point.y + 'px' }"
      :class="{ targeting: preview === index }"
      v-on="chapterEvents(index)" @click="selectChapter(index)">
      <span>0{{ index + 1 }}</span>
      <small aria-hidden="true">{{ profile.chapters[index]?.name }}</small>
    </button>
    <i v-if="moon?.visible" :key="signal ?? -1" aria-hidden="true"
      :style="{ left: moon.x + 'px', top: moon.y + 'px', width: moon.diameter + 18 + 'px' }" />
  </nav>
</template>

<style scoped>
svg { position: absolute; inset: 0; fill: none; stroke: #bdeaff; stroke-width: 1; }
.axis { animation: measure 2.1s both; }
.axis path:first-child, .leader {
  stroke-dasharray: 1;
  animation: trace .65s both;
}
.leader { animation: trace .45s both, release 1.35s both; }
.axis + .leader { animation-delay: 1.25s; }
.leader.preview { animation: none; opacity: .58; }
button {
  position: absolute;
  pointer-events: auto;
  transform: translate(-22px, -50%);
  width: 60px;
  height: 44px;
  padding: 0 0 0 37px;
  background: none;
  border: none;
  color: #91a7c3;
  text-align: left;
  text-shadow: 0 1px 6px #010713;
  font: 13px/1 ui-monospace, monospace;
  cursor: pointer;
  transition: color .24s;
}
small {
  position: absolute;
  right: 32px;
  bottom: 39px;
  opacity: 0;
  color: #d6eeff;
  font: italic 15px/1 var(--font-ui);
  text-shadow: 0 1px 5px #020815, 0 1px 10px #020815;
  pointer-events: none;
  transition: opacity .2s;
}
button.targeting small { opacity: 1; }
button::before, button::after, i {
  content: '';
  position: absolute;
  top: 50%;
  left: 22px;
  transform: translate(-50%, -50%);
  width: 7px;
  aspect-ratio: 1;
  border-radius: 50%;
  background: #647791;
  transition: background .25s, box-shadow .25s;
}
button:is([aria-current], .targeting) { color: #e0fbff; }
button:is([aria-current], .targeting)::before {
  width: 10px;
  background: #dafaff;
  box-shadow: 0 0 0 4px #b0eeff20, 0 0 13px 3px #8deaff99;
}
button::after, i {
  width: 23px;
  background: transparent;
  border: 1px solid #aff8ff91;
  outline: 1px dashed #b8f1ff70;
  outline-offset: 3px;
  opacity: 0;
}
button.targeting::after, i { animation: lock .35s both; }
button:active::before { background: white; box-shadow: 0 0 0 7px #c7f6ff66, 0 0 20px #bceaff; }
@keyframes lock { from { opacity: 0; transform: translate(-50%, -50%) scale(1.5) rotate(-32deg); } to { opacity: 1; } }
@keyframes measure { 0%, 100% { opacity: 0; } 35%, 57% { opacity: .43; } }
@keyframes trace { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes release { 0%, 68% { opacity: .6; } 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  svg { display: none; }
  button, button::before, small { transition: none; }
  button.targeting::after, i { animation: none; opacity: 1; }
}
</style>
