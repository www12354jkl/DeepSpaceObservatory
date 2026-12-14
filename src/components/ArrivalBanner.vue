<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { WORLDS } from '@/config/worlds';
import { useFlight } from '@/composables/useFlight';

const arrivalRef = ref<HTMLDivElement | null>(null);
const arrivalNameRef = ref<HTMLElement | null>(null);
const displayTitle = ref('');

const { arrivalVersion, arrivalWorld, isFlying } = useFlight();
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let activeAnimations: Animation[] = [];

function cancelAll() {
  for (const anim of activeAnimations) anim.cancel();
  activeAnimations = [];
}

function handleMotionChange(event: MediaQueryListEvent) {
  if (event.matches) cancelAll();
}

motionQuery.addEventListener('change', handleMotionChange);

watch(isFlying, (flying) => {
  if (flying) cancelAll();
});

watch(arrivalVersion, async () => {
  cancelAll();
  displayTitle.value = WORLDS[arrivalWorld.value].name;
  await nextTick();
  if (motionQuery.matches || isFlying.value) return;

  const overlayEl = arrivalRef.value;
  const fromEl = arrivalNameRef.value;
  const toEl = document.querySelector<HTMLElement>('#location-name');
  const plateEl = document.querySelector<HTMLElement>('.world-plate');
  const viewBodyEl = document.querySelector<HTMLElement>('.view-body');
  if (!overlayEl || !fromEl || !toEl) return;

  const overlay = overlayEl.getBoundingClientRect();
  const from = fromEl.getBoundingClientRect();
  const to = toEl.getBoundingClientRect();
  if (from.width <= 0 || to.width <= 0) return;

  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const x = to.left + to.width / 2 - startX;
  const y = to.top + to.height / 2 - startY;
  const settled = `translate(${x}px, ${y}px) scale(${to.width / from.width})`;
  const duration = 1600;

  overlayEl.style.transformOrigin = `${startX - overlay.left}px ${startY - overlay.top}px`;
  activeAnimations = [
    overlayEl.animate(
      [
        { opacity: 0, transform: 'translateY(8px)', easing: 'ease-out' },
        { opacity: 1, transform: 'none', offset: 0.2 },
        { opacity: 1, transform: 'none', offset: 0.5, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
        { opacity: 1, transform: settled, offset: 0.84 },
        { opacity: 0, transform: settled },
      ],
      duration,
    ),
  ];

  if (plateEl) {
    activeAnimations.push(
      plateEl.animate(
        [
          { opacity: 0 },
          { opacity: 0, offset: 0.78, easing: 'ease-out' },
          { opacity: 1, offset: 0.94 },
          { opacity: 1 },
        ],
        duration,
      ),
    );
  }

  if (viewBodyEl) {
    activeAnimations.push(
      viewBodyEl.animate(
        [
          { opacity: 0, transform: 'translateY(10px)' },
          {
            opacity: 0,
            transform: 'translateY(10px)',
            offset: 0.8,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        duration,
      ),
    );
  }
});

onBeforeUnmount(() => {
  motionQuery.removeEventListener('change', handleMotionChange);
  cancelAll();
});
</script>

<template>
  <div ref="arrivalRef" class="arrival" :class="{ 'is-luna': arrivalWorld === 'moon' }" aria-hidden="true">
    <span>ARRIVED</span>
    <strong><b ref="arrivalNameRef" class="arrival-name">{{ displayTitle }}</b></strong>
  </div>
</template>

<style scoped>
.arrival {
  position: fixed;
  inset: 18svh 0 auto;
  z-index: 6;
  display: grid;
  justify-items: center;
  gap: 8px;
  opacity: 0;
  pointer-events: none;
  text-shadow: 0 2px 12px #04070e, 0 0 28px #04070e;
}

/* Keep the distant Earth visible during the title's descent. */
@media (min-width: 761px) {
  .arrival.is-luna {
    right: 44%;
    top: 23svh;
  }
}

.arrival span {
  color: var(--accent);
  font: 400 13px/1.2 var(--font-ui);
  letter-spacing: 0.34em;
}

.arrival strong {
  display: flex;
  align-items: center;
  gap: clamp(14px, 3vw, 38px);
  font: 400 clamp(50px, 6.8vw, 88px)/1.08 var(--font-display);
  letter-spacing: 0.1em;
}

.arrival strong::before,
.arrival strong::after {
  content: "";
  width: clamp(26px, 7vw, 100px);
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--accent));
}

.arrival strong::after {
  transform: scaleX(-1);
}

.arrival-name {
  font: inherit;
}
</style>
