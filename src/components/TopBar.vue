<script setup lang="ts">
import { computed } from 'vue';
import { useFlight } from '@/composables/useFlight';
import { useHud } from '@/composables/useHud';

const { toggleStarMap } = useFlight();
const { hudMode, cycleHudMode } = useHud();

const hudLabel = computed(() => {
  if (hudMode.value === 'tactical') return 'HUD · TAC';
  if (hudMode.value === 'clean') return 'HUD · OFF';
  return 'HUD';
});

const hudShortLabel = computed(() => {
  if (hudMode.value === 'tactical') return 'TAC';
  if (hudMode.value === 'clean') return 'OFF';
  return 'HUD';
});

const hudAriaLabel = computed(() => {
  if (hudMode.value === 'tactical') return 'HUD mode: Tactical. Activate to switch to Clean view.';
  if (hudMode.value === 'clean') return 'HUD mode: Clean. Activate to restore Minimal HUD.';
  return 'HUD mode: Minimal. Activate to switch to Tactical HUD.';
});
</script>

<template>
  <header class="top-bar">
    <div class="brand">
      <button
        type="button"
        class="brand-star"
        aria-label="Open Solar System Atlas"
        aria-haspopup="dialog"
        title="Open Star Map (M)"
        @click="toggleStarMap(true)"
      >
        <span aria-hidden="true">✦</span>
      </button>
      <span class="brand-name">Deep Space Observatory</span>
    </div>

    <div class="top-actions">
      <button
        type="button"
        class="hud-trigger"
        :class="{
          'is-tactical': hudMode === 'tactical',
          'is-clean': hudMode === 'clean',
        }"
        :data-hud-mode="hudMode"
        :aria-label="hudAriaLabel"
        title="Cycle HUD Mode (H): Minimal / Tactical / Clean"
        @click="cycleHudMode()"
      >
        <i class="hud-dot" aria-hidden="true" />
        <span class="hud-label-full">{{ hudLabel }}</span>
        <span class="hud-label-short" aria-hidden="true">{{ hudShortLabel }}</span>
        <kbd>H</kbd>
      </button>

      <button
        type="button"
        class="map-trigger"
        aria-haspopup="dialog"
        @click="toggleStarMap(true)"
      >
        <i class="dot" aria-hidden="true" />
        Star Map
        <kbd>M</kbd>
      </button>
    </div>
  </header>
</template>

<style scoped>
.top-bar {
  position: relative;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
  min-width: 0;
}

.brand-name {
  font: 500 16px/1.2 var(--font-ui);
  letter-spacing: 0.04em;
  color: #edf3fb;
}

.brand-star {
  width: 40px;
  min-height: 40px;
  margin-left: -8px;
  padding: 0;
  flex-shrink: 0;
}

.brand-star span {
  font-size: 22px;
  color: transparent;
  background: linear-gradient(
    145deg,
    color-mix(in srgb, color-mix(in srgb, #eafaff, #fff1d8 var(--mars-tint, 0%)), #f0ffff var(--uranus-tint, 0%)) 8%,
    color-mix(in srgb, color-mix(in srgb, #7acbff, #ffac77 var(--mars-tint, 0%)), #9cd8db var(--uranus-tint, 0%)) 52%,
    color-mix(in srgb, color-mix(in srgb, #587bed, #ed657f var(--mars-tint, 0%)), #4d8298 var(--uranus-tint, 0%)) 92%
  );
  background-clip: text;
}

@media (forced-colors: active) {
  .brand-star span {
    color: CanvasText;
    background: none;
  }
}

.top-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.hud-trigger,
.map-trigger {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
  white-space: nowrap;
  min-height: 36px;
  padding: 6px 13px;
  border: 1px solid #758aa44d;
  border-radius: 999px;
  background: #080e1999;
  color: #d6e2f0;
  font: 400 13.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  backdrop-filter: blur(6px);
  transition: border-color 180ms ease, color 180ms ease, box-shadow 200ms ease, background-color 200ms ease;
}

.hud-trigger {
  gap: 8px;
  font-variant-numeric: tabular-nums;
}

.hud-label-short {
  display: none;
}

.hud-trigger:hover,
.map-trigger:hover {
  border-color: var(--accent);
  color: #fff;
}

.hud-trigger.is-tactical {
  border-color: color-mix(in srgb, var(--accent) 84%, transparent);
  background: color-mix(in srgb, var(--accent) 12%, #080e19cc);
  color: #f3f9ff;
  box-shadow:
    0 0 18px color-mix(in srgb, var(--accent) 28%, transparent),
    inset 0 0 10px color-mix(in srgb, var(--accent) 12%, transparent);
}

.hud-trigger.is-clean {
  border-color: #758aa433;
  color: var(--text-muted);
}

.hud-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--accent) 68%, transparent);
  background: color-mix(in srgb, var(--accent) 32%, transparent);
  transition: background-color 180ms ease, box-shadow 180ms ease, opacity 180ms ease;
}

.hud-trigger.is-tactical .hud-dot {
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent);
}

.hud-trigger.is-clean .hud-dot {
  border-color: #758aa480;
  background: transparent;
  opacity: 0.55;
}

.dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent);
}

kbd {
  padding: 1px 6px;
  border: 1px solid #758aa452;
  border-radius: 4px;
  color: var(--text-muted);
  font: 11px/1.3 var(--mono);
}

.hud-trigger.is-tactical kbd {
  border-color: color-mix(in srgb, var(--accent) 52%, transparent);
  color: #dcebf9;
}

@media (max-width: 760px) {
  .top-bar {
    gap: 8px 10px;
  }

  .brand {
    gap: 4px;
  }

  .brand-star {
    width: 34px;
    min-height: 34px;
    margin-left: -6px;
  }

  .brand-star span {
    font-size: 19px;
  }

  .brand-name {
    font-size: 14px;
    letter-spacing: 0.015em;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .top-actions {
    gap: 6px;
  }

  .hud-trigger,
  .map-trigger {
    gap: 6px;
    min-height: 34px;
    padding: 5px 10px;
    font-size: 12.5px;
  }

  kbd {
    display: none;
  }
}

@media (max-width: 520px) {
  .hud-label-full {
    display: none;
  }

  .hud-label-short {
    display: inline;
  }
}

@media (max-width: 420px) {
  .top-bar {
    gap: 6px;
  }

  .brand-star {
    width: 30px;
    min-height: 30px;
  }

  .brand-name {
    font-size: 13px;
    letter-spacing: 0.01em;
  }

  .top-actions {
    gap: 5px;
  }

  .hud-trigger,
  .map-trigger {
    gap: 5px;
    padding: 5px 8.5px;
    font-size: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hud-trigger,
  .map-trigger,
  .hud-dot {
    transition: none;
  }
}
</style>
