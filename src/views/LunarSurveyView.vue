<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { getLunarLab, LUNAR_LABS, lunarLabHashPath, type LunarLabId } from '@/data/lunarLabs';
import { useOrbitalView } from '@/composables/useOrbitalView';
import TerminatorSurvey from '@/views/TerminatorSurvey.vue';
import SlingshotSurvey from '@/views/SlingshotSurvey.vue';
import BezierSurvey from '@/views/BezierSurvey.vue';

const props = defineProps<{
  site: LunarLabId;
  zoom: number;
  terminatorParams: { sunAngle: number; scatter: number };
}>();

const emit = defineEmits<{
  'update:terminatorParams': [params: { sunAngle: number; scatter: number }];
}>();

const { closeDetail } = useOrbitalView();
const lab = computed(() => getLunarLab(props.site));
const clamp01 = (t: number) => Math.max(0, Math.min(t, 1));
const reveal = computed(() => clamp01((props.zoom - 0.71) / 0.29));
const lock = computed(() => clamp01((props.zoom - 0.09) * 5) * clamp01((0.84 - props.zoom) * 7));
</script>

<template>
  <section
    class="survey-ui"
    :aria-label="`${lab.craterName} lunar survey`"
    :style="{ '--reveal': reveal }"
  >
    <div class="shade" :style="{ opacity: Math.min(1, zoom * 2) }" />
    <button
      type="button"
      class="return"
      :style="{ opacity: clamp01(zoom * 5) }"
      @click="closeDetail"
    >
      ←　Return to Orbit <kbd>Esc</kbd>
    </button>

    <div
      class="lock"
      aria-hidden="true"
      :style="{ opacity: lock, transform: 'translate(-50%,-50%) scale(' + (0.72 + zoom * 0.65) + ')' }"
    >
      <i /> <b>＋</b>
      <span>{{ lab.displayCode }}　/　{{ lab.craterName.toUpperCase() }}<br />{{ lab.coordDisplay }}</span>
    </div>

    <div class="target" :style="{ opacity: lock }">
      <small>Target locked</small>{{ lab.craterName }}
    </div>

    <div class="readout" :style="{ opacity: clamp01(zoom * 5) }">
      {{ (1 + 7 * zoom ** 2).toFixed(1) }}× <i />
    </div>

    <div class="experiment" :inert="zoom < 0.99">
      <Transition name="station-fade">
        <TerminatorSurvey
          v-if="site === 'terminator'"
          key="terminator"
          :terminator-params="terminatorParams"
          @update:terminator-params="emit('update:terminatorParams', $event)"
        />
        <SlingshotSurvey
          v-else-if="site === 'slingshot'"
          key="slingshot"
        />
        <BezierSurvey
          v-else
          key="bezier"
        />
      </Transition>

      <nav aria-label="Lunar stations">
        <template v-for="station in LUNAR_LABS" :key="station.id">
          <span
            v-if="station.id === site"
            :data-station="station.indexLabel"
            aria-current="page"
            :aria-label="`${station.code} ${station.craterName}`"
          >{{ station.indexLabel }}</span>
          <RouterLink
            v-else
            :to="lunarLabHashPath(station.id)"
            replace
            :data-station="station.indexLabel"
            :aria-label="`${station.code} ${station.craterName}`"
          >{{ station.indexLabel }}</RouterLink>
        </template>
      </nav>
    </div>
  </section>
</template>

<style scoped>
.survey-ui {
  position: fixed;
  inset: 0;
  z-index: 4;
  color: #eef6ff;
  font: 14px var(--mono);
  pointer-events: auto;
  overflow: hidden;
}

.shade,
.experiment,
.survey-ui :deep(.station-layer) {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.shade {
  background:
    linear-gradient(#02060ad9, transparent 22%, transparent 60%, #01040aeb),
    linear-gradient(90deg, #02061133, transparent 38%, #01040a63);
}

.return,
nav a,
.survey-ui :deep(button) {
  color: inherit;
  font: inherit;
  background: none;
  cursor: pointer;
  pointer-events: auto;
  border: none;
  padding: 0;
}

.return:hover,
nav a:hover,
.survey-ui :deep(button:hover) {
  color: #aafff9;
}

.survey-ui button.return {
  position: absolute;
  top: clamp(78px, 11svh, 120px);
  left: 5vw;
  z-index: 3;
  border: 1px solid #d3e8ff55;
  padding: 10px 16px;
  border-radius: 22px;
  background: #04091180;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  font: 16px var(--font-ui);
  transition: border-color 180ms ease, color 180ms ease, background-color 180ms ease;
}

.survey-ui button.return:hover {
  border-color: #aafff988;
  background: #07121fa8;
}

kbd {
  font-size: 11px;
  opacity: 0.78;
  margin-left: 10px;
}

.lock {
  position: absolute;
  width: min(48vw, 56vh);
  aspect-ratio: 1.4;
  left: 50%;
  top: 50%;
  text-align: center;
  background:
    linear-gradient(white, white) left top/22px 1px,
    linear-gradient(white, white) left top/1px 22px,
    linear-gradient(white, white) right top/22px 1px,
    linear-gradient(white, white) right top/1px 22px,
    linear-gradient(white, white) left bottom/22px 1px,
    linear-gradient(white, white) left bottom/1px 22px,
    linear-gradient(white, white) right bottom/22px 1px,
    linear-gradient(white, white) right bottom/1px 22px;
  background-repeat: no-repeat;
}

.lock i {
  position: absolute;
  width: 110%;
  aspect-ratio: 1;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 1px dashed #e3faff80;
}

.lock i::before {
  content: "";
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  background: repeating-conic-gradient(#fff9 0 0.18deg, transparent 0.18deg 4deg);
  mask: radial-gradient(closest-side, transparent 97%, black 97%);
}

.lock b {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  font-size: 32px;
  font-weight: 200;
}

.lock span {
  position: absolute;
  left: 85%;
  bottom: 103%;
  white-space: nowrap;
  text-align: left;
  line-height: 1.8;
  letter-spacing: 2px;
  text-shadow: 0 1px 5px black;
}

small,
.survey-ui :deep(small) {
  font: 12px var(--mono);
  text-transform: uppercase;
  letter-spacing: 2px;
  color: #c0f4f4;
  display: block;
}

.target,
.survey-ui :deep(header) {
  position: absolute;
  bottom: 6%;
  left: 5%;
  text-shadow: 0 2px 14px black;
}

.target,
.survey-ui :deep(h1) {
  font: 400 clamp(32px, 3.55vw, 68px)/1.06 var(--font-display);
  margin: 12px 0;
}

.readout {
  position: absolute;
  right: 5%;
  bottom: 7%;
  font-size: 17px;
  font-variant-numeric: tabular-nums;
  display: flex;
  gap: 16px;
  align-items: center;
}

.readout i {
  width: 130px;
  height: 10px;
  background:
    repeating-linear-gradient(90deg, #d6faff99 0 1px, transparent 1px 10px),
    linear-gradient(#ffffff80, #ffffff80) center/100% 1px no-repeat;
}

.experiment {
  opacity: var(--reveal);
}

.survey-ui :deep(.trajectory) {
  position: absolute;
  left: 42%;
  top: 49%;
  height: 96%;
  width: 80%;
  transform: translate(-50%, -50%);
  overflow: visible;
}

.survey-ui :deep(header),
.survey-ui :deep(.instrument),
nav {
  pointer-events: auto;
}

.survey-ui :deep(header) {
  transform: translateY(calc((1 - var(--reveal)) * 14px));
}

.survey-ui :deep(.notes-toggle) {
  font: 17px var(--font-ui);
  padding: 6px 0;
}

.survey-ui :deep(.notes) {
  position: absolute;
  bottom: 100%;
  width: min(430px, 84vw);
  background: #070e18ed;
  padding: 20px;
  border: 1px solid #b6e5ee66;
  line-height: 1.7;
  max-height: 45svh;
  overflow: auto;
  overscroll-behavior: contain;
}

@supports not selector(::-webkit-scrollbar) {
  .survey-ui :deep(.notes) {
    scrollbar-width: thin;
    scrollbar-color: #9beee855 transparent;
  }
}

.survey-ui :deep(.notes::-webkit-scrollbar) {
  width: 4px;
}

.survey-ui :deep(.notes::-webkit-scrollbar-button) {
  display: none;
}

.survey-ui :deep(.notes::-webkit-scrollbar-track) {
  background: transparent;
}

.survey-ui :deep(.notes::-webkit-scrollbar-thumb) {
  border-radius: 999px;
  background: #9beee848;
}

.survey-ui :deep(.notes p) {
  margin: 12px 0;
}

.survey-ui :deep(.notes code) {
  display: inline-block;
  color: #bffff8;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.survey-ui :deep(.instrument) {
  position: absolute;
  right: 4%;
  top: 49%;
  width: clamp(250px, 22vw, 370px);
  margin-right: calc((1 - var(--reveal)) * -28px);
  transform: translateY(-50%);
  background: #dfffff77;
  --clip: polygon(
    16px 0,
    calc(100% - 16px) 0,
    100% 16px,
    100% calc(100% - 16px),
    calc(100% - 16px) 100%,
    16px 100%,
    0 calc(100% - 16px),
    0 16px
  );
  clip-path: var(--clip);
  padding: 1px;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.survey-ui :deep(.instrument-inner) {
  padding: clamp(18px, 1.6vw, 30px);
  clip-path: var(--clip);
  background: linear-gradient(130deg, #101a23f5, #090f15f0);
  display: grid;
  gap: 20px;
}

.survey-ui :deep(.instrument small i) {
  display: inline-block;
  width: 7px;
  height: 7px;
  background: #abfffc;
  border-radius: 50%;
  box-shadow: 0 0 12px cyan;
  margin-right: 7px;
}

.survey-ui :deep(label),
.survey-ui :deep(.angle) {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 8px;
}

.survey-ui :deep(output) {
  font-variant-numeric: tabular-nums;
}

.survey-ui :deep(input[type="range"]) {
  appearance: none;
  -webkit-appearance: none;
  grid-column: 1 / -1;
  width: 100%;
  height: 18px;
  background: transparent;
  accent-color: #b2fff8;
  cursor: pointer;
}

.survey-ui :deep(input[type="range"]::-webkit-slider-runnable-track) {
  height: 2px;
  background: linear-gradient(90deg, #a9fff6 var(--fill), #ffffff45 var(--fill));
  box-shadow: 0 0 8px #5fffe644;
}

.survey-ui :deep(input[type="range"]::-webkit-slider-thumb) {
  appearance: none;
  -webkit-appearance: none;
  height: 14px;
  width: 14px;
  margin-top: -6px;
  border-radius: 50%;
  background: radial-gradient(at 35% 30%, white, #92a6ab);
  box-shadow: 0 0 9px #89e9fa88;
}

.survey-ui :deep(input[type="range"]::-moz-range-track) {
  height: 2px;
  background: linear-gradient(90deg, #a9fff6 var(--fill), #ffffff45 var(--fill));
}

.survey-ui :deep(input[type="range"]::-moz-range-thumb) {
  height: 14px;
  width: 14px;
  border: none;
  border-radius: 50%;
  background: radial-gradient(at 35% 30%, white, #92a6ab);
  box-shadow: 0 0 9px #89e9fa88;
}

.survey-ui :deep(.angle) {
  font-size: 12px;
  color: #a0c6c9;
}

.survey-ui :deep(.buttons) {
  display: flex;
  gap: 10px;
  border-top: 1px solid #dff6ff35;
  padding-top: 15px;
}

.survey-ui :deep(.buttons button) {
  border: 1px solid #beffff88;
  border-radius: 5px;
  padding: 10px;
  background: #96fff90a;
  transition:
    border-color 180ms ease,
    background-color 180ms ease,
    color 180ms ease,
    box-shadow 180ms ease;
}

.survey-ui :deep(.buttons button:hover) {
  border-color: #abfff4cc;
  background: #96fff918;
}

.survey-ui :deep(.run) {
  flex: 1;
}

nav {
  position: absolute;
  left: 50%;
  bottom: 7%;
  z-index: 2;
  transform: translateX(-50%);
  display: flex;
  gap: 12px;
  letter-spacing: 2px;
  align-items: center;
}

nav a {
  opacity: 0.72;
  text-decoration: none;
  padding: 8px;
}

nav span {
  color: #bffff8;
  border-bottom: 1px solid;
  padding: 4px 2px;
}

.station-fade-enter-active {
  transition: opacity 280ms ease-out;
}

.station-fade-leave-active {
  transition: opacity 220ms ease-in;
  pointer-events: none;
}

.station-fade-leave-active :deep(*) {
  pointer-events: none !important;
}

.station-fade-enter-from,
.station-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .station-fade-enter-active,
  .station-fade-leave-active {
    transition: none;
  }
}

@media (max-width: 760px), (max-aspect-ratio: 108/100) {
  .survey-ui button.return {
    top: 72px;
    font-size: 14px;
    padding: 8px 14px;
  }

  .survey-ui :deep(.trajectory) {
    left: 50%;
    top: 31%;
    width: 114vw;
    height: 52svh;
  }

  .survey-ui :deep(.instrument) {
    margin-right: 0;
    top: auto;
    bottom: 16px;
    width: min(90%, 460px);
    right: 50%;
    transform: translateX(50%);
  }

  .survey-ui :deep(.instrument-inner) {
    padding: 15px 18px;
    gap: 12px;
  }

  .survey-ui :deep(header) {
    bottom: 286px;
    z-index: 1;
  }

  .survey-ui :deep(h1) {
    font-size: clamp(24px, 6vw, 34px);
    margin: 7px 0;
  }

  small,
  .survey-ui :deep(small) {
    font-size: 10px;
    letter-spacing: 1px;
  }

  .readout {
    right: 5%;
    top: 83px;
    bottom: auto;
    font-size: 14px;
  }

  .readout i {
    display: none;
  }

  nav {
    bottom: 236px;
    left: auto;
    right: 6%;
    font-size: 12px;
    transform: none;
  }

  nav a {
    padding: 5px 8px;
  }

  .lock span {
    left: 50%;
    transform: translateX(-50%);
    text-align: center;
    font-size: 11px;
    letter-spacing: 1px;
  }

  .survey-ui :deep(.notes) {
    max-height: 32svh;
  }
}

@media (max-height: 600px) {
  .survey-ui {
    overflow-y: auto;
  }

  .experiment {
    min-height: 650px;
  }
}
</style>
