<script setup lang="ts">
import { computed } from 'vue';
import { useFlight } from '@/composables/useFlight';
import { useSolarClock } from '@/composables/useSolarClock';

const props = defineProps<{ showOrbitUi: boolean }>();
const { currentWorld, isFlying, sceneReady } = useFlight();
const {
  clockMode,
  displayHour,
  formattedTime,
  phaseLabel,
  facingPhase,
  meridianLabel,
  subsolarLabel,
  showTelemetry,
  notifyInteraction,
  setManualHour,
  toggleSlowSpin,
  resetToRealtime,
} = useSolarClock();

const visible = computed(() => props.showOrbitUi && sceneReady.value && currentWorld.value === 'earth');

function handleSliderInput(event: Event) {
  const input = event.target as HTMLInputElement;
  notifyInteraction(true);
  setManualHour(Number(input.value));
}

function handleSliderRelease() {
  notifyInteraction(false);
}
</script>

<template>
  <div
    v-show="visible"
    class="solar-ctrl"
    :class="{ 'is-flying': isFlying }"
    aria-label="Earth Astronomical Clock"
  >
    <div
      class="solar-telemetry"
      :class="{ 'is-visible': showTelemetry && !isFlying }"
      aria-live="off"
    >
      <span class="telemetry-meridian">{{ meridianLabel }}</span>
      <span class="telemetry-sep" aria-hidden="true">·</span>
      <span class="telemetry-phase">{{ facingPhase }}</span>
      <span class="telemetry-dot" aria-hidden="true">·</span>
      <span class="telemetry-subsolar">Subsolar {{ subsolarLabel }}</span>
    </div>

    <div class="solar-meta">
      <span class="sun-glyph" aria-hidden="true">☀</span>
      <span class="solar-time">{{ formattedTime }}</span>
      <span class="solar-phase">{{ phaseLabel }}</span>
      <button
        type="button"
        class="solar-btn"
        :aria-pressed="clockMode === 'slow'"
        title="Toggle between 1× real-time rotation and gentle slow orbit"
        @click="toggleSlowSpin"
      >
        Slow
      </button>
      <button
        v-show="clockMode !== 'realtime'"
        type="button"
        class="solar-btn is-reset"
        @click="resetToRealtime"
      >
        Live
      </button>
    </div>

    <div class="solar-slider-row">
      <span class="solar-hint">Drag Earth or scrub time</span>
      <input
        class="solar-slider"
        type="range"
        min="0"
        max="24"
        step="0.05"
        :value="displayHour.toFixed(2)"
        aria-label="Scrub Earth local time from 00:00 to 24:00"
        @pointerdown="notifyInteraction(true)"
        @pointerup="handleSliderRelease"
        @pointercancel="handleSliderRelease"
        @change="handleSliderRelease"
        @blur="handleSliderRelease"
        @input="handleSliderInput"
      />
    </div>
  </div>
</template>

<style scoped>
.solar-ctrl {
  position: fixed;
  right: var(--gutter);
  bottom: clamp(56px, 7svh, 92px);
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  transition: opacity 340ms ease, transform 340ms ease;
  text-shadow: 0 1px 12px #04070e;
}

.solar-ctrl.is-flying {
  opacity: 0;
  pointer-events: none;
}

.solar-telemetry {
  position: absolute;
  bottom: calc(100% + 7px);
  right: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 280ms ease, transform 280ms ease;
  font: 11px/1.2 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.08em;
  color: var(--text-subtle);
}

.solar-telemetry.is-visible {
  opacity: 0.92;
  transform: translateY(0);
}

.telemetry-meridian {
  color: var(--accent);
}

.telemetry-phase {
  font: italic 11.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  color: var(--text-muted);
}

.telemetry-sep,
.telemetry-dot {
  opacity: 0.55;
}

.telemetry-subsolar {
  opacity: 0.82;
}

@media (prefers-reduced-motion: reduce) {
  .solar-telemetry {
    transform: none;
    transition: opacity 160ms ease;
  }
}

.solar-meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text-muted);
}

.sun-glyph {
  color: #ffd9a0;
  font-size: 13px;
}

.solar-time {
  font: 12.5px/1.3 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.05em;
  color: #e6f2ff;
}

.solar-phase {
  font: italic 12.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  color: var(--accent);
  opacity: 0.88;
}

.solar-btn {
  min-height: 24px;
  padding: 2px 9px;
  border: 1px solid #758aa459;
  border-radius: 999px;
  background: #080e19a6;
  color: var(--text-muted);
  font: 400 12px/1.2 var(--font-ui);
  letter-spacing: 0.04em;
}

.solar-btn.is-reset {
  color: var(--accent);
}

.solar-btn[aria-pressed="true"] {
  border-color: var(--accent);
  color: var(--accent);
}

.solar-btn:hover {
  border-color: var(--accent);
  color: #fff;
}

.solar-slider-row {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.solar-hint {
  font: italic 12px/1.2 var(--font-ui);
  color: var(--text-subtle);
  letter-spacing: 0.03em;
}

.solar-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 148px;
  height: 18px;
  background: transparent;
  cursor: ew-resize;
  margin: 0;
}

.solar-slider:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: 999px;
}

.solar-slider::-webkit-slider-runnable-track {
  height: 1px;
  background: linear-gradient(90deg, #5d78a066, #a8d9ffcc 50%, #ffbe8a99 78%, #5d78a066);
}

.solar-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 10px;
  height: 10px;
  margin-top: -4.5px;
  border-radius: 50%;
  border: 1px solid #fff3dc;
  background: #ffe1ad;
  box-shadow: 0 0 10px #ffd28a99;
}

.solar-slider::-moz-range-track {
  height: 1px;
  background: linear-gradient(90deg, #5d78a066, #a8d9ffcc 50%, #ffbe8a99 78%, #5d78a066);
}

.solar-slider::-moz-range-thumb {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1px solid #fff3dc;
  background: #ffe1ad;
  box-shadow: 0 0 10px #ffd28a99;
}

@media (max-width: 760px) {
  .solar-ctrl {
    position: relative;
    right: auto;
    bottom: auto;
    align-items: flex-start;
    gap: 5px;
    width: 100%;
    margin-bottom: 10px;
  }

  .solar-telemetry {
    left: 0;
    right: auto;
    bottom: calc(100% + 4px);
    font-size: 10.5px;
  }

  .solar-slider-row {
    width: 100%;
    justify-content: space-between;
    gap: 10px;
  }

  .solar-slider {
    width: min(148px, 42vw);
    flex-shrink: 0;
  }
}
</style>
