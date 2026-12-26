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
        <button class="optical-control" type="button" @click="backToMars">← Back to Notes</button>
        <button class="optical-control" type="button" @click="toggleStarMap(true)">Open Star Map</button>
      </div>
    </article>

    <RouterLink v-else class="land-link optical-control destination-link" :to="MARS_SURFACE_PATH">
      <svg class="insignia" viewBox="0 0 36 36" aria-hidden="true">
        <g class="landing-zone">
          <ellipse cx="18" cy="29" rx="13" ry="3.2" />
          <path d="M2 29h6m20 0h6M18 31v3" />
        </g>
        <g class="lander">
          <path d="M11 14V9l4-4h6l4 4v5l-2 3H13zM9 14h18M18 5V2" />
          <path d="M14 10h8" stroke-width="2.5" />
          <path d="M12 15l-5 7H5m19-7 5 7h2M16 17l-1 3h6l-1-3" />
          <path class="plume" d="M16 22l2 4 2-4" fill="currentColor" stroke="none" />
        </g>
      </svg>
      Land on Mars
      <span class="destination-tail" aria-hidden="true">
        SURFACE
        <svg width="14" height="16" viewBox="0 0 14 16"><path d="M7 1v13m-5-5 5 5 5-5" /></svg>
      </span>
    </RouterLink>
  </section>
</template>

<style scoped>
.land-link { margin-bottom: 6px; }
.landing-zone { opacity: .55; }
.land-link:is(:hover, :focus-visible) .landing-zone { opacity: 1; }

@media (prefers-reduced-motion: no-preference) {
  .lander, .destination-tail svg { transition: transform .55s cubic-bezier(.22,.8,.24,1); }
  .plume, .landing-zone { transition: opacity .3s; }
  .land-link:is(:hover, :focus-visible) .lander { transform: translateY(6px); }
  .land-link:is(:hover, :focus-visible) .plume { opacity: 0; }
  .land-link:is(:hover, :focus-visible) .destination-tail svg { transform: translateY(3px); }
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
</style>
