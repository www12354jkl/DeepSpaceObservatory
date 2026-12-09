<script setup lang="ts">
import { WORLDS } from '@/config/worlds';

const world = WORLDS.earth;
</script>

<template>
  <section class="world-view">
    <h1>{{ world.heading }}</h1>
    <p class="intro">{{ world.intro }}</p>
  </section>
</template>

<style scoped>
h1 {
  margin: 0 0 16px;
  font: 400 clamp(44px, 5.6vw, 80px)/1.03 var(--font-display);
  letter-spacing: 0.015em;
  text-wrap: balance;
}

.intro {
  margin: 0;
  font: italic 16px/1.6 var(--font-ui);
  color: var(--text-muted);
  max-width: 34ch;
  text-wrap: pretty;
}
</style>
