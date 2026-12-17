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
      class="explore"
      to="/saturn/telemetry"
      @pointermove="sheen.onPointerMove"
      @pointerleave="sheen.onPointerLeave"
    >
      <span class="plaque-surface" aria-hidden="true" />
      <span class="plaque-sweep" aria-hidden="true" />
      <span class="plaque-emblem" aria-hidden="true">♄</span>
      <span class="plaque-label">Explore the Rings</span>
      <span class="plaque-sep" aria-hidden="true" />
      <span class="plaque-arrow" aria-hidden="true">↗</span>
    </RouterLink>
  </section>
</template>

<style scoped>
.explore {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 12px 18px 12px 16px;
  color: #fff2d6;
  text-decoration: none;
  font: 400 16.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  text-shadow: 0 1px 6px rgba(3, 6, 12, 0.85);
  filter: drop-shadow(0 10px 26px rgba(0, 0, 0, 0.54));
  transition:
    color 220ms ease,
    filter 280ms ease,
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
.plaque-surface {
  position: absolute;
  inset: 0;
  z-index: -2;
  pointer-events: none;
  clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
  background: linear-gradient(
    135deg,
    rgba(255, 236, 190, 0.8) 0%,
    rgba(226, 184, 114, 0.34) 38%,
    rgba(164, 130, 82, 0.22) 68%,
    rgba(255, 226, 166, 0.62) 100%
  );
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  transition: background 240ms ease;
}
.plaque-surface::before {
  content: '';
  position: absolute;
  inset: 1px;
  clip-path: polygon(
    9.4px 0,
    100% 0,
    100% calc(100% - 9.4px),
    calc(100% - 9.4px) 100%,
    0 100%,
    0 9.4px
  );
  background:
    linear-gradient(180deg, rgba(255, 238, 198, 0.09) 0%, transparent 46%),
    linear-gradient(148deg, rgba(24, 20, 17, 0.86) 0%, rgba(7, 10, 16, 0.92) 66%, rgba(16, 14, 18, 0.88) 100%);
}
.plaque-surface::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 16px;
  top: 1px;
  height: 1px;
  background: linear-gradient(90deg, rgba(255, 246, 220, 0.82), rgba(255, 226, 168, 0.18) 58%, transparent);
  opacity: 0.72;
  transition: opacity 240ms ease;
}
.plaque-sweep {
  position: absolute;
  inset: 1px;
  z-index: -1;
  pointer-events: none;
  overflow: hidden;
  clip-path: polygon(
    9.4px 0,
    100% 0,
    100% calc(100% - 9.4px),
    calc(100% - 9.4px) 100%,
    0 100%,
    0 9.4px
  );
}
.plaque-sweep::before {
  content: '';
  position: absolute;
  inset: -45% -25%;
  width: 44%;
  background: linear-gradient(108deg, transparent 20%, rgba(255, 238, 198, 0.17) 50%, transparent 80%);
  transform: translate3d(-170%, 0, 0) skewX(-18deg);
  transition: transform 680ms cubic-bezier(0.22, 1, 0.36, 1);
}
.plaque-sweep::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(
    165px circle at var(--mx, 50%) var(--my, 50%),
    rgba(255, 224, 162, 0.24),
    transparent 70%
  );
  opacity: var(--sheen, 0);
  transition: opacity 220ms ease;
}
.plaque-emblem {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid rgba(248, 211, 148, 0.34);
  background: radial-gradient(circle at 35% 30%, rgba(248, 211, 148, 0.18), rgba(10, 12, 18, 0.4));
  color: #fae0ac;
  font-size: 13px;
  line-height: 1;
  text-shadow: 0 0 10px rgba(248, 211, 148, 0.45);
  transition:
    border-color 240ms ease,
    box-shadow 240ms ease,
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}
.plaque-sep {
  width: 1px;
  height: 14px;
  background: linear-gradient(180deg, transparent, rgba(248, 211, 148, 0.45), transparent);
}
.plaque-arrow {
  display: inline-block;
  font-size: 13px;
  color: #f8d394;
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), color 220ms ease;
}
.explore:hover,
.explore:focus-visible {
  color: #fff9eb;
  filter:
    drop-shadow(0 12px 30px rgba(0, 0, 0, 0.62))
    drop-shadow(0 0 22px rgba(248, 211, 148, 0.28));
}
.explore:is(:hover, :focus-visible) .plaque-surface {
  background: linear-gradient(
    135deg,
    rgba(255, 244, 214, 0.98) 0%,
    rgba(248, 211, 148, 0.54) 40%,
    rgba(216, 174, 108, 0.36) 70%,
    rgba(255, 236, 190, 0.88) 100%
  );
}
.explore:is(:hover, :focus-visible) .plaque-surface::after {
  opacity: 1;
}
.explore:is(:hover, :focus-visible) .plaque-sweep::before {
  transform: translate3d(340%, 0, 0) skewX(-18deg);
}
.explore:is(:hover, :focus-visible) .plaque-emblem {
  border-color: rgba(255, 234, 184, 0.72);
  box-shadow: 0 0 12px rgba(248, 211, 148, 0.36);
  transform: scale(1.06);
}
.explore:is(:hover, :focus-visible) .plaque-arrow {
  color: #fff4d8;
  transform: translate3d(2.5px, -2.5px, 0);
}
.explore:focus-visible {
  outline: none;
  filter:
    drop-shadow(0 0 1.5px #ffe8b8)
    drop-shadow(0 0 16px rgba(248, 211, 148, 0.48));
}
.explore:active {
  transform: scale(0.975);
}
@media (prefers-reduced-motion: reduce) {
  .explore,
  .plaque-surface,
  .plaque-surface::after,
  .plaque-sweep::before,
  .plaque-emblem,
  .plaque-arrow {
    transition: none;
  }
  .plaque-sweep::before {
    display: none;
  }
  .explore:active,
  .explore:is(:hover, :focus-visible) .plaque-emblem,
  .explore:is(:hover, :focus-visible) .plaque-arrow {
    transform: none;
  }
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
