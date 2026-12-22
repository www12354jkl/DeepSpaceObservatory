<script setup lang="ts">
import { computed } from 'vue';
import { useFlight } from '@/composables/useFlight';
import { useHud } from '@/composables/useHud';

defineProps<{ showNebula: boolean }>();
const nebulaSpeed = defineModel<number>('nebulaSpeed', { required: true });
const modes = [
  { speed: 0, label: 'Real Time' },
  { speed: 1, label: 'Deep Time' },
  { speed: 5, label: 'Time Lapse' },
];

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
        <svg class="brand-emblem" viewBox="0 0 32 32" aria-hidden="true">
          <defs>
            <radialGradient id="brand-orb-grad" cx="32%" cy="28%" r="76%">
              <stop offset="0%" stop-color="var(--emblem-hi)" />
              <stop offset="52%" stop-color="var(--emblem-mid)" />
              <stop offset="100%" stop-color="var(--emblem-deep)" />
            </radialGradient>
            <linearGradient id="brand-ring-front" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="var(--emblem-hi)" />
              <stop offset="56%" stop-color="var(--emblem-mid)" />
              <stop offset="100%" stop-color="var(--emblem-deep)" />
            </linearGradient>
          </defs>
          <g transform="rotate(7.77 16 16)">
            <path
              class="emblem-ring-back"
              d="M 16 3.2 A 4.1 12.8 0 0 0 16 28.8"
              fill="none"
              stroke="var(--emblem-mid)"
              stroke-opacity="0.46"
              stroke-width="1.5"
              stroke-linecap="round"
            />
            <circle class="emblem-orb" cx="16" cy="16" r="5.9" fill="url(#brand-orb-grad)" />
            <path
              class="emblem-ring-front"
              d="M 16 3.2 A 4.1 12.8 0 0 1 16 28.8"
              fill="none"
              stroke="url(#brand-ring-front)"
              stroke-width="1.75"
              stroke-linecap="round"
            />
            <circle class="emblem-moon" cx="18.74" cy="6.49" r="1.35" fill="var(--emblem-hi)" />
          </g>
        </svg>
      </button>
      <span class="brand-name">Deep Space Observatory</span>
    </div>

    <div class="top-actions">
      <label v-if="showNebula" class="nebula-mode map-trigger" title="Nebula · Observation speed">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <ellipse cx="12" cy="12" rx="11" ry="5" transform="rotate(-32 12 12)" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <circle cx="12" cy="12" r="8.5" stroke-dasharray="1 3" />
        </svg>
        <span>{{ modes.find(mode => mode.speed === nebulaSpeed)?.label }}</span>
        <select v-model="nebulaSpeed" aria-label="Nebula observation speed" @keydown.stop>
          <option v-for="mode in modes" :key="mode.speed" :value="mode.speed">{{ mode.label }}</option>
        </select>
      </label>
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
  --emblem-hi: color-mix(in srgb, color-mix(in srgb, #f0fcff, #fff2dc var(--mars-tint, 0%)), #f2ffff var(--uranus-tint, 0%));
  --emblem-mid: color-mix(in srgb, color-mix(in srgb, #7acbff, #ffac77 var(--mars-tint, 0%)), #9cd8db var(--uranus-tint, 0%));
  --emblem-deep: color-mix(in srgb, color-mix(in srgb, #3d62cc, #c84b62 var(--mars-tint, 0%)), #34687d var(--uranus-tint, 0%));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  min-height: 40px;
  margin-left: -8px;
  padding: 0;
  flex-shrink: 0;
}

.brand-emblem {
  width: 24px;
  height: 24px;
  overflow: visible;
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--emblem-mid) 36%, transparent));
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), filter 220ms ease;
}

.brand-star:is(:hover, :focus-visible) .brand-emblem {
  transform: scale(1.08) rotate(-4deg);
  filter: drop-shadow(0 0 10px color-mix(in srgb, var(--emblem-mid) 68%, transparent));
}

@media (forced-colors: active) {
  .brand-emblem {
    filter: none;
  }

  .emblem-orb,
  .emblem-moon {
    fill: CanvasText;
  }

  .emblem-ring-back,
  .emblem-ring-front {
    stroke: CanvasText;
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
  border: 1px solid #758aa454;
  border-radius: 999px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.065), transparent 55%),
    #080e19a8;
  color: #d6e2f0;
  font: 400 13.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12);
  transition:
    border-color 200ms ease,
    color 200ms ease,
    box-shadow 220ms ease,
    background-color 200ms ease,
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.hud-trigger {
  gap: 8px;
  font-variant-numeric: tabular-nums;
}

.hud-label-short {
  display: none;
}

.hud-trigger:hover,
.map-trigger:hover,
.hud-trigger:focus-visible,
.map-trigger:focus-visible {
  border-color: color-mix(in srgb, var(--accent) 82%, white 18%);
  color: #fff;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.2),
    0 0 20px color-mix(in srgb, var(--accent) 22%, transparent);
}

.hud-trigger:active,
.map-trigger:active {
  transform: scale(0.97);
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

  .brand-emblem {
    width: 21px;
    height: 21px;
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

.nebula-mode {
  position: relative;
  pointer-events: auto;
}
.nebula-mode svg { color: var(--accent, #a9d5ff); }
.nebula-mode select {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  color-scheme: dark;
}
.nebula-mode:focus-within { outline: 2px solid currentColor; outline-offset: 3px; }
@media (min-width: 1041px) and (max-width: 1390px) {
  .top-actions:has(.nebula-mode) kbd { display: none; }
}
@media (max-width: 1210px) {
  .nebula-mode span { display: none; }
  .nebula-mode.map-trigger { padding-inline: 7px; }
}
@media (max-width: 460px) {
  .brand-name { white-space: normal; text-wrap: balance; }
}
@media (prefers-reduced-motion: reduce) {
  .nebula-mode.map-trigger { display: none; }
  .brand-emblem,
  .hud-trigger,
  .map-trigger,
  .hud-dot {
    transition: none;
  }
  .hud-trigger:active,
  .map-trigger:active {
    transform: none;
  }
}
</style>
