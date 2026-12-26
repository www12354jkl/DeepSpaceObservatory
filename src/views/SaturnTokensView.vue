<script setup lang="ts">
import { WORLDS } from '@/config/worlds';
import { useOpticalSheen } from '@/composables/useOpticalSheen';

const world = WORLDS.saturn;
const sheen = useOpticalSheen();
</script>

<template>
  <section class="world-view">
    <h1>{{ world.heading }}</h1>
    <p class="intro">{{ world.intro }}</p>
    <RouterLink
      class="explore optical-control destination-link"
      to="/saturn/telemetry"
      @pointermove="sheen.onPointerMove"
      @pointerleave="sheen.onPointerLeave"
    >
      <span class="optical-sheen" aria-hidden="true" />
      <svg class="insignia" viewBox="-18 -18 36 36" aria-hidden="true">
        <g transform="rotate(-23)">
          <path d="M-17 0a17 4 0 0 1 34 0" opacity=".62" />
          <ellipse rx="9.6" ry="8.8" fill="#24232a" />
          <path d="M-8-4Q0-2 8-4M-9-1Q0 1 9-1" stroke-width=".9" opacity=".6" />
          <path d="M-17 0a17 4 0 0 0 34 0" stroke-width="1.7" />
          <path class="glint" d="M-17 0a17 4 0 0 0 34 0" pathLength="1" />
        </g>
      </svg>
      Explore the Rings
      <span class="destination-tail" aria-hidden="true">
        <svg width="18" height="16" viewBox="0 0 18 16"><path d="M3 14 15 2H5m10 0v10" /></svg>
      </span>
    </RouterLink>
  </section>
</template>

<style scoped>
.glint {
  stroke: white;
  stroke-width: 2.5;
  stroke-dasharray: .09 1;
  opacity: 0;
  filter: drop-shadow(0 0 2px var(--accent));
}
@media (prefers-reduced-motion: no-preference) {
  .explore:is(:hover, :focus-visible) .glint { animation: ring-pass .65s ease-in-out; }
  .destination-tail svg { transition: transform .24s; }
  .explore:is(:hover, :focus-visible) .destination-tail svg { transform: translate(2px, -2px); }
}
@keyframes ring-pass {
  from { stroke-dashoffset: .09; }
  20%, 75% { opacity: 1; }
  to { stroke-dashoffset: -1; }
}

h1 {
  margin: 0 0 16px;
  font: 400 clamp(44px, 5.6vw, 80px)/1.03 var(--font-display);
  letter-spacing: 0.015em;
  text-wrap: balance;
}

.intro {
  margin: 0 0 18px;
  font: italic 16px/1.6 var(--font-ui);
  color: var(--text-muted);
  max-width: 31ch;
  text-wrap: balance;
}

@media (min-width: 761px) {
  .world-view { max-width: min(32vw, 405px); }
  h1 { font-size: clamp(52px, 6vw, 96px); }
  .intro { font-size: clamp(15px, 1.38vw, 22px); color: #d3d4d8; }
}
</style>
