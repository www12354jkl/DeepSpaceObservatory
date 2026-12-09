<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useFlight } from '@/composables/useFlight';

const router = useRouter();
const { currentWorld, isFlying, sceneReady, marsPreviewHovered, setMarsPreviewHovered } = useFlight();

const visible = computed(() => sceneReady.value && !isFlying.value && currentWorld.value === 'earth');

function flyToMars() {
  setMarsPreviewHovered(false);
  router.push('/mars');
}
</script>

<template>
  <button
    v-show="visible"
    type="button"
    class="mars-beacon"
    :class="{ 'is-lit': marsPreviewHovered }"
    aria-label="Fly to Mars Notes"
    @click="flyToMars"
    @mouseenter="setMarsPreviewHovered(true)"
    @mouseleave="setMarsPreviewHovered(false)"
    @focus="setMarsPreviewHovered(true)"
    @blur="setMarsPreviewHovered(false)"
  >
    <span aria-hidden="true">✦</span>
    Mars · Notes
  </button>
</template>

<style scoped>
.mars-beacon {
  position: fixed;
  top: 17%;
  left: clamp(230px, 31vw, 430px);
  display: inline-flex;
  gap: 9px;
  align-items: center;
  min-height: 44px;
  padding: 4px 10px 4px 4px;
  color: #dfc3b0;
  font: italic 13.5px/1.2 var(--font-ui);
  letter-spacing: 0.04em;
  text-shadow: 0 1px 10px #04070e;
}

.mars-beacon span {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 1px solid #b7998466;
  border-radius: 50%;
  color: #ffbea3;
  font: normal 12px/1 var(--font-ui);
  transition: border-color 180ms ease, box-shadow 180ms ease;
}

.mars-beacon.is-lit span,
.mars-beacon:hover span,
.mars-beacon:focus-visible span {
  border-color: #ffa789;
  box-shadow: 0 0 14px #ff9d795b;
}

@media (max-width: 760px) {
  .mars-beacon {
    top: 112px;
    left: 16px;
  }
}
</style>
