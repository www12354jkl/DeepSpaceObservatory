<script setup lang="ts">
import { computed } from 'vue';
import { useFlight } from '@/composables/useFlight';
import { useLunarPhase } from '@/composables/useLunarPhase';

const props = defineProps<{ showOrbitUi: boolean }>();
const { currentWorld, isFlying, sceneReady } = useFlight();
const {
  phaseMode,
  phase,
  illumination,
  phaseName,
  lunarAgeDays,
  setManualPhase,
  resetToLivePhase,
} = useLunarPhase();

const visible = computed(() => props.showOrbitUi && sceneReady.value && currentWorld.value === 'moon');

const moonLitPath = computed(() => {
  const p = phase.value;
  if (p < 0.015 || p > 0.985) return '';
  const r = 5.6;
  const cx = 7;
  const topY = 7 - r;
  const botY = 7 + r;
  if (Math.abs(p - 0.5) < 0.015) {
    return `M ${cx} ${topY} A ${r} ${r} 0 1 1 ${cx} ${botY} A ${r} ${r} 0 1 1 ${cx} ${topY} Z`;
  }
  const rx = Math.max(0.08, Math.abs(Math.cos(p * Math.PI * 2)) * r);
  const waxing = p < 0.5;
  const outerSweep = waxing ? 1 : 0;
  const innerSweep = waxing ? (p < 0.25 ? 0 : 1) : (p < 0.75 ? 0 : 1);
  return `M ${cx} ${topY} A ${r} ${r} 0 0 ${outerSweep} ${cx} ${botY} A ${rx.toFixed(2)} ${r} 0 0 ${innerSweep} ${cx} ${topY} Z`;
});

const ageText = computed(() => `${lunarAgeDays.value.toFixed(1)}d`);

function handleSliderInput(event: Event) {
  const input = event.target as HTMLInputElement;
  setManualPhase(Number(input.value));
}
</script>

<template>
  <div
    v-show="visible"
    class="lunar-ctrl"
    :class="{ 'is-flying': isFlying }"
    aria-label="Lunar Phase Instrument"
  >
    <div class="lunar-meta">
      <svg class="phase-disc" viewBox="0 0 14 14" aria-hidden="true">
        <circle cx="7" cy="7" r="5.6" fill="#0d1522" stroke="rgba(217, 228, 242, 0.36)" stroke-width="0.75" />
        <path v-if="moonLitPath" :d="moonLitPath" fill="#e6effb" />
      </svg>
      <span class="lunar-phase-name">{{ phaseName }}</span>
      <span class="lunar-sep" aria-hidden="true">·</span>
      <span class="lunar-illum">{{ illumination }}%</span>
      <span class="lunar-age">{{ ageText }}</span>
      <button
        v-show="phaseMode !== 'live'"
        type="button"
        class="lunar-btn"
        @click="resetToLivePhase"
      >
        Live
      </button>
    </div>

    <div class="lunar-slider-row">
      <span class="lunar-hint">Drag Moon or scrub phase</span>
      <input
        class="lunar-slider"
        type="range"
        min="0"
        max="1"
        step="0.004"
        :value="phase.toFixed(3)"
        aria-label="Scrub lunar synodic phase from New Moon to Full Moon and back"
        @input="handleSliderInput"
      />
    </div>
  </div>
</template>

<style scoped>
.lunar-ctrl {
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

.lunar-ctrl.is-flying {
  opacity: 0;
  pointer-events: none;
}

.lunar-meta {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-muted);
}

.phase-disc {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  filter: drop-shadow(0 0 5px rgba(217, 228, 242, 0.32));
}

.lunar-phase-name {
  font: italic 13px/1.2 var(--font-ui);
  letter-spacing: 0.025em;
  color: #e6effb;
}

.lunar-sep {
  opacity: 0.5;
}

.lunar-illum {
  font: 12px/1.3 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.05em;
  color: var(--accent);
}

.lunar-age {
  font: 11px/1.3 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.05em;
  color: var(--text-subtle);
}

.lunar-btn {
  min-height: 24px;
  padding: 2px 9px;
  border: 1px solid rgba(217, 228, 242, 0.32);
  border-radius: 999px;
  background: rgba(9, 14, 24, 0.72);
  color: var(--accent);
  font: 400 12px/1.2 var(--font-ui);
  letter-spacing: 0.04em;
}

.lunar-btn:hover {
  border-color: var(--accent);
  color: #fff;
}

.lunar-slider-row {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.lunar-hint {
  font: italic 12px/1.2 var(--font-ui);
  color: var(--text-subtle);
  letter-spacing: 0.03em;
}

.lunar-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 148px;
  height: 18px;
  background: transparent;
  cursor: ew-resize;
  margin: 0;
}

.lunar-slider:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: 999px;
}

.lunar-slider::-webkit-slider-runnable-track {
  height: 1px;
  background: linear-gradient(
    90deg,
    rgba(116, 144, 184, 0.42),
    rgba(226, 236, 248, 0.9) 50%,
    rgba(116, 144, 184, 0.42)
  );
}

.lunar-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 10px;
  height: 10px;
  margin-top: -4.5px;
  border-radius: 50%;
  border: 1px solid #f4f8ff;
  background: #dce6f4;
  box-shadow: 0 0 10px rgba(217, 228, 242, 0.65);
}

.lunar-slider::-moz-range-track {
  height: 1px;
  background: linear-gradient(
    90deg,
    rgba(116, 144, 184, 0.42),
    rgba(226, 236, 248, 0.9) 50%,
    rgba(116, 144, 184, 0.42)
  );
}

.lunar-slider::-moz-range-thumb {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1px solid #f4f8ff;
  background: #dce6f4;
  box-shadow: 0 0 10px rgba(217, 228, 242, 0.65);
}

@media (max-width: 760px) {
  .lunar-ctrl {
    position: relative;
    right: auto;
    bottom: auto;
    align-items: flex-start;
    gap: 5px;
    width: 100%;
    margin-bottom: 10px;
  }

  .lunar-slider-row {
    width: 100%;
    justify-content: space-between;
    gap: 10px;
  }

  .lunar-slider {
    width: min(148px, 42vw);
    flex-shrink: 0;
  }
}
</style>
