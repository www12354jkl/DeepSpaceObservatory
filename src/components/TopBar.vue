<script setup lang="ts">
import { computed } from 'vue';
import NebulaSpeedMenu from './NebulaSpeedMenu.vue';
import { useFlight } from '@/composables/useFlight';
import { useHud } from '@/composables/useHud';

defineProps<{ showNebula: boolean }>();
const nebulaSpeed = defineModel<number>('nebulaSpeed', { required: true });

const { currentWorld, toggleStarMap } = useFlight();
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
        :data-world="currentWorld"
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
      <NebulaSpeedMenu v-if="showNebula" v-model="nebulaSpeed" />
      <button
        type="button"
        class="hud-trigger optical-control"
        :class="{
          'is-tactical': hudMode === 'tactical',
          'is-clean': hudMode === 'clean',
        }"
        :data-hud-mode="hudMode"
        :aria-label="hudAriaLabel"
        title="Cycle HUD Mode (H): Minimal / Tactical / Clean"
        @click="cycleHudMode()"
      >
        <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path class="sights" d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5" />
          <circle v-if="hudMode !== 'clean'" cx="12" cy="12" r="4" />
          <path v-if="hudMode === 'tactical'" d="M12 2v6m0 8v6M2 12h6m8 0h6" />
          <path v-else-if="hudMode === 'clean'" d="M5 20L19 4" />
          <circle v-else cx="12" cy="12" r=".8" fill="currentColor" />
        </svg>
        <span class="hud-label-full">{{ hudLabel }}</span>
        <span class="hud-label-short" aria-hidden="true">{{ hudShortLabel }}</span>
        <kbd>H</kbd>
      </button>

      <button
        type="button"
        class="map-trigger optical-control"
        aria-haspopup="dialog"
        @click="toggleStarMap(true)"
      >
        <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path class="route" d="M3 16 8 5 14 13 21 7M14 13l4 7" pathLength="1" />
          <g fill="currentColor" stroke="none">
            <circle cx="3" cy="16" r="1.8"/><circle cx="8" cy="5" r="1.8"/>
            <circle cx="21" cy="7" r="1.8"/><circle cx="18" cy="20" r="1.4"/>
            <path d="M14 8q.7 4.3 5 5-4.3.7-5 5-.7-4.3-5-5 4.3-.7 5-5"/>
          </g>
        </svg>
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

.brand-star[data-world="saturn"] {
  --emblem-hi: #fff9e9;
  --emblem-mid: #eed59b;
  --emblem-deep: #945729;
}
.brand-star[data-world="moon"] {
  --emblem-hi: #fff;
  --emblem-mid: #d9e4f2;
  --emblem-deep: #68758b;
}
@media (prefers-reduced-motion: no-preference) {
  .brand-emblem stop { transition: stop-color .8s; }
  .emblem-ring-back { transition: stroke .8s; }
  .emblem-moon { transition: fill .8s; }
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

.glyph {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.35;
  stroke-linecap: round;
  color: var(--accent);
}
.hud-label-short { display: none; }
.hud-trigger.is-clean { color: var(--text-muted); }
.hud-trigger.is-tactical .glyph,
.optical-control:is(:hover, :focus-visible) .glyph {
  filter: drop-shadow(0 0 5px color-mix(in srgb, var(--accent) 65%, transparent));
}
@media (prefers-reduced-motion: no-preference) {
  .sights { transform-origin: center; transition: transform .52s cubic-bezier(.16,.78,.18,1); }
  .hud-trigger:is(:hover, :focus-visible) .sights { transform: scale(.8); }
  .map-trigger:is(:hover, :focus-visible) .route {
    stroke-dasharray: 1;
    animation: chart .6s ease-out;
  }
}
@keyframes chart { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }

/* The compass occupies the middle third until it moves to the second row. */
@media (1040px < width <= 1520px) {
  .top-actions:has(.nebula-mode) kbd { display: none; }
  .optical-control { padding-inline: 10px; gap: 6px; }
}
@media (max-width: 760px) {
  .top-bar { gap: 10px; }
  .brand { gap: 4px; }
  .brand-star { width: 34px; margin-left: -6px; }
  .brand-emblem { width: 21px; height: 21px; }
  .brand-name { font-size: 14px; letter-spacing: .015em; white-space: normal; text-wrap: balance; }
  .top-actions { gap: 6px; }
  .optical-control { padding-inline: 9px; font-size: 13px; gap: 6px; }
  kbd { display: none; }
}
@media (max-width: 530px), (1040px < width <= 1390px) {
  .hud-label-full { display: none; }
  .hud-label-short { display: inline; }
}
@media (max-width: 480px) {
  .top-bar { gap: 5px; }
  .brand-star { width: 30px; }
  .brand-name { font-size: 13px; letter-spacing: .01em; }
  .top-actions { gap: 5px; }
  .optical-control { font-size: 12px; gap: 4px; padding-inline: 7px; }
  .glyph { width: 17px; height: 17px; }
}
@media (max-width: 375px) {
  .hud-trigger .glyph, .map-trigger .glyph { display: none; }
  .hud-trigger { min-width: 42px; }
}
@media (prefers-reduced-motion: reduce) {
  .brand-emblem { transition: none; }
}
</style>
