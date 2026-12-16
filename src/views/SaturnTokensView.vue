<script setup lang="ts">
import { WORLDS } from '@/config/worlds';

const world = WORLDS.saturn;
</script>

<template>
  <section class="world-view">
    <h1>{{ world.heading }}</h1>
    <p class="intro">{{ world.intro }}</p>
    <RouterLink class="explore" to="/saturn/telemetry"><span>♄</span> Explore the Rings <span>↗</span></RouterLink>
  </section>
</template>

<style scoped>
.explore {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 11px 17px;
  border: 1px solid #efd09782;
  border-radius: 6px;
  background: #0a0a0d9e;
  color: #ffe5b8;
  text-decoration: none;
  font: 17px var(--font-ui);
  transition: box-shadow .24s, border-color .24s;
}
.explore:hover, .explore:focus-visible { border-color: #f8d89c; box-shadow: 0 0 30px #ffc58026; }
.explore span:last-child { font-size: 13px; }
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
