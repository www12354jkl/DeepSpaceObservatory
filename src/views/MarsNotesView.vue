<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { WORLDS } from '@/config/worlds';
import { FEATURED_NOTES_BY_SLUG } from '@/data/featuredNotes';
import { MARS_SURFACE_PATH } from '@/data/marsProjects';
import { useFlight } from '@/composables/useFlight';

const props = defineProps<{ slug?: string | null }>();
const route = useRoute();
const router = useRouter();
const { toggleStarMap } = useFlight();
const world = WORLDS.mars;

const activeSlug = computed(() => {
  if (props.slug !== undefined) return props.slug;
  return typeof route.params.slug === 'string' ? route.params.slug : null;
});

const activeNote = computed(() =>
  activeSlug.value ? FEATURED_NOTES_BY_SLUG[activeSlug.value] ?? null : null,
);

function backToMars() {
  router.push('/mars');
}
</script>

<template>
  <section class="world-view" :class="{ 'is-reading': Boolean(activeNote) }">
    <h1>{{ activeNote ? activeNote.title : world.heading }}</h1>
    <p class="intro">{{ activeNote ? activeNote.meta : world.intro }}</p>

    <article v-if="activeNote" class="sample-note">
      <p v-for="(paragraph, idx) in activeNote.paragraphs" :key="idx">
        {{ paragraph }}
      </p>
      <div class="note-actions">
        <button type="button" @click="backToMars">← Back to Notes</button>
        <button type="button" @click="toggleStarMap(true)">Open Star Map</button>
      </div>
    </article>

    <RouterLink v-else class="land-link" :to="MARS_SURFACE_PATH">
      <span class="land-dot" aria-hidden="true" />
      <span class="land-text">
        <span class="land-arrow" aria-hidden="true">↓</span>
        Land on Mars
      </span>
      <span class="land-tag" aria-hidden="true">SURFACE</span>
    </RouterLink>
  </section>
</template>

<style scoped>
.land-link {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  margin-bottom: 6px;
  padding: 8px 10px 8px 15px;
  border: 1px solid rgba(255, 184, 152, 0.36);
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(44, 24, 20, 0.72), rgba(14, 10, 14, 0.84));
  color: #f8ece5;
  font: 500 14.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  text-decoration: none;
  text-shadow: none;
  -webkit-backdrop-filter: blur(12px) saturate(125%);
  backdrop-filter: blur(12px) saturate(125%);
  box-shadow:
    inset 0 1px 0 rgba(255, 226, 210, 0.24),
    inset 0 -1px 0 rgba(255, 140, 102, 0.1),
    0 10px 28px rgba(4, 6, 12, 0.44),
    0 0 20px rgba(255, 150, 110, 0.1);
  transition:
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 200ms ease,
    background 220ms ease,
    box-shadow 240ms ease,
    color 180ms ease;
}

.land-link:hover,
.land-link:focus-visible {
  transform: translateY(-2px);
  border-color: rgba(255, 198, 170, 0.74);
  background: linear-gradient(180deg, rgba(64, 33, 25, 0.82), rgba(20, 12, 15, 0.9));
  color: #ffffff;
  box-shadow:
    inset 0 1px 0 rgba(255, 236, 224, 0.38),
    inset 0 0 14px rgba(255, 168, 130, 0.14),
    0 14px 34px rgba(4, 6, 12, 0.54),
    0 0 28px rgba(255, 152, 112, 0.28);
}

.land-link:active {
  transform: translateY(0);
}

.land-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow:
    0 0 8px var(--accent),
    0 0 14px rgba(255, 150, 112, 0.55);
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease;
}

.land-text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.land-arrow {
  display: inline-block;
  color: var(--accent);
  font-size: 14px;
  line-height: 1;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms ease;
}

.land-tag {
  padding: 3px 8px;
  border: 1px solid rgba(255, 184, 152, 0.24);
  border-radius: 999px;
  background: rgba(255, 174, 138, 0.08);
  color: rgba(255, 208, 186, 0.88);
  font: 500 10px/1.2 var(--mono);
  letter-spacing: 0.13em;
  text-transform: uppercase;
  transition: border-color 200ms ease, background-color 200ms ease, color 180ms ease;
}

.land-link:hover .land-dot,
.land-link:focus-visible .land-dot {
  transform: scale(1.18);
  box-shadow:
    0 0 10px #ffd8c4,
    0 0 18px rgba(255, 156, 116, 0.85);
}

.land-link:hover .land-arrow,
.land-link:focus-visible .land-arrow {
  transform: translateY(2px);
  color: #ffe2d2;
}

.land-link:hover .land-tag,
.land-link:focus-visible .land-tag {
  border-color: rgba(255, 198, 170, 0.45);
  background: rgba(255, 174, 138, 0.15);
  color: #fff0e7;
}

@media (prefers-reduced-motion: reduce) {
  .land-link,
  .land-dot,
  .land-arrow,
  .land-tag {
    transition: none;
  }

  .land-link:hover,
  .land-link:focus-visible,
  .land-link:active,
  .land-link:hover .land-dot,
  .land-link:focus-visible .land-dot,
  .land-link:hover .land-arrow,
  .land-link:focus-visible .land-arrow {
    transform: none;
  }
}

h1 {
  margin: 0 0 16px;
  font: 400 clamp(44px, 5.6vw, 80px)/1.03 var(--font-display);
  letter-spacing: 0.015em;
  text-wrap: balance;
}

.is-reading h1 {
  max-width: 13em;
  font: 500 clamp(28px, 3.6vw, 48px)/1.2 var(--font-article);
  letter-spacing: 0.02em;
}

.intro {
  margin: 0 0 24px;
  font: italic 16px/1.6 var(--font-ui);
  color: var(--text-muted);
  max-width: 34ch;
  text-wrap: pretty;
}

.sample-note {
  max-width: 36ch;
  font-family: var(--font-article);
}

.sample-note p {
  margin: 0 0 14px;
  font-size: 14.5px;
  line-height: 1.8;
  color: #d2dbe6;
  text-wrap: pretty;
}

.note-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: 8px;
}

.note-actions button {
  padding: 4px 0;
  min-height: 36px;
  font: italic 13.5px/1.3 var(--font-ui);
  letter-spacing: 0.03em;
  color: var(--accent);
}

</style>
