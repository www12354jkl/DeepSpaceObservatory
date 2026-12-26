<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';

const speed = defineModel<number>({ required: true });
const modes = [
  { speed: 0, label: 'Real Time' },
  { speed: 1, label: 'Deep Time' },
  { speed: 5, label: 'Time Lapse' },
];
const selected = computed(() => modes.findIndex(mode => mode.speed === speed.value));
const root = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const open = ref(false);
const active = ref(0);

function show(index = selected.value) {
  active.value = index;
  open.value = true;
  trigger.value?.focus({ preventScroll: true });
}

function toggle() {
  if (open.value) open.value = false;
  else show();
}

function choose(index: number) {
  speed.value = modes[index].speed;
  open.value = false;
}

function handleKey(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key;
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const step = key === 'ArrowDown' ? 1 : -1;
    show(open.value ? (active.value + step + modes.length) % modes.length : selected.value);
  } else if (key === 'Home' || key === 'End') {
    show(key === 'Home' ? 0 : modes.length - 1);
  } else if (key === 'Enter' || key === ' ') {
    if (!event.repeat) {
      if (open.value) choose(active.value);
      else show();
    }
  } else if (key === 'Escape' && open.value) {
    open.value = false;
  } else {
    const match = modes.findIndex(mode => mode.label[0].toLowerCase() === key.toLowerCase());
    if (match === -1) return;
    show(match);
  }
  event.preventDefault();
  event.stopPropagation();
}

// Keep focus on the trigger and announce the pending choice via aria-activedescendant.
watchEffect(onCleanup => {
  if (!open.value) return;
  function dismiss(event: PointerEvent) {
    if (!root.value?.contains(event.target as Node)) open.value = false;
  }
  document.addEventListener('pointerdown', dismiss, true);
  onCleanup(() => document.removeEventListener('pointerdown', dismiss, true));
});
</script>

<template>
  <div ref="root" class="nebula-mode">
    <button ref="trigger" type="button" role="combobox" class="speed-trigger optical-control"
      aria-label="Nebula observation speed" aria-haspopup="listbox" aria-controls="nebula-speeds"
      :aria-expanded="open" :aria-activedescendant="open ? 'speed-' + active : undefined"
      :data-speed="speed" :title="'Nebula · ' + modes[selected].label"
      @click="toggle" @keydown="handleKey" @blur="open = false">
      <svg class="orbit" viewBox="0 0 24 24" aria-hidden="true">
        <ellipse cx="12" cy="12" rx="11" ry="5" transform="rotate(-32 12 12)" />
        <circle cx="12" cy="12" r="9" stroke-dasharray="1 3.04" />
        <circle cx="21.3" cy="6.2" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="2" fill="currentColor" />
      </svg>
      <span>{{ modes[selected].label }}</span>
      <svg class="chevron" viewBox="0 0 10 6" aria-hidden="true"><path d="m1 1 4 4 4-4" /></svg>
    </button>

    <Transition name="reveal">
      <div v-show="open" class="speed-panel" @mousedown.prevent>
        <div class="caption" aria-hidden="true">Nebula speed</div>
        <ul id="nebula-speeds" role="listbox" aria-label="Nebula observation speed">
          <li v-for="(mode, i) in modes" :id="'speed-' + i" :key="mode.speed" role="option"
            :aria-selected="selected === i" :class="{ active: active === i }"
            @pointermove="active = i" @click="choose(i)">
            <svg class="dial" viewBox="0 0 24 24" aria-hidden="true">
              <template v-if="i === 0">
                <circle cx="12" cy="12" r="8.5" />
                <path d="M12 6.5V12l4 2.5" />
              </template>
              <template v-else-if="i === 1">
                <ellipse cx="12" cy="12" rx="11" ry="5" transform="rotate(-32 12 12)" />
                <circle cx="12" cy="12" r="9" stroke-dasharray="1 3.04" />
                <circle cx="12" cy="12" r="2" fill="currentColor" />
              </template>
              <path v-else d="m2 6 6 6-6 6m7-12 6 6-6 6m7-12 6 6-6 6" />
            </svg>
            {{ mode.label }}
            <svg v-if="selected === i" class="lock" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 0Q9 7 16 8Q9 9 8 16Q7 9 0 8Q7 7 8 0" fill="currentColor" stroke="none" />
            </svg>
          </li>
        </ul>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.nebula-mode { position: relative; pointer-events: auto; }
.speed-trigger { gap: 6px; padding-inline: 9px; }
svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.35;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.orbit, .chevron { color: var(--accent); }
[data-speed="0"] .orbit { opacity: .6; }
[data-speed="5"] .orbit { transform: rotate(-28deg); }
.chevron { width: 9px; height: 6px; }
[aria-expanded="true"] .chevron { transform: rotate(180deg); }

.speed-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  width: 202px;
  max-height: calc(100svh - 88px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 7px;
  color: #c5d3e5;
  background: linear-gradient(135deg, var(--accent), #849cb343 42%, #849cb35c 78%, var(--accent));
  clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 12px 100%, 0 calc(100% - 12px));
  backdrop-filter: blur(18px);
  isolation: isolate;
}
.speed-panel::before {
  content: '';
  position: absolute;
  inset: 1px;
  z-index: -1;
  clip-path: inherit;
  background: linear-gradient(140deg, #121f32f7, #050b16f7);
}
.caption {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 7px 9px 9px;
  font: 10px/1.4 var(--mono);
  text-transform: uppercase;
  letter-spacing: .15em;
  color: var(--accent);
}
.caption::after {
  content: '';
  height: 1px;
  flex: 1;
  background: linear-gradient(90deg, currentColor, transparent);
  opacity: .45;
}
ul { list-style: none; padding: 0; margin: 0; }
li {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  padding: 0 12px;
  font: 400 16px/1 var(--font-ui);
  cursor: pointer;
}
.dial { width: 18px; height: 18px; }
li[aria-selected="true"] {
  color: var(--accent);
  box-shadow: inset 2px 0 var(--accent);
  background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 18%, transparent), transparent);
}
li.active {
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  color: white;
}
.lock {
  width: 13px;
  height: 13px;
  margin-left: auto;
  color: var(--accent);
  filter: drop-shadow(0 0 5px currentColor);
}
@media (prefers-reduced-motion: no-preference) {
  .orbit, .chevron { transition: transform .4s cubic-bezier(.16,.78,.18,1); }
  .speed-trigger:is(:hover, [aria-expanded="true"]) .orbit { transform: rotate(132deg); }
  .reveal-enter-active, .reveal-leave-active { transition: opacity .16s, transform .22s; transform-origin: 15% 0; }
  .reveal-enter-from, .reveal-leave-to { transform: translateY(-5px) scaleY(.94); opacity: 0; }
  .reveal-leave-active { pointer-events: none; }
}
@media (1040px < width <= 1274px), (max-width: 850px) {
  .speed-trigger span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .chevron { display: none; }
}
@media (max-width: 480px) {
  .speed-trigger { min-width: 38px; }
  .orbit { width: 17px; height: 17px; }
}
@media (max-width: 375px) {
  .speed-panel { left: -36px; }
}
@media (prefers-reduced-motion: reduce) {
  .nebula-mode { display: none; }
}
@media (forced-colors: active) {
  .speed-panel { border: 1px solid ButtonText; }
  li.active { outline: 1px solid Highlight; }
}
</style>
