<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { WORLDS } from '@/config/worlds';
import { FEATURED_NOTES, FEATURED_NOTES_BY_SLUG } from '@/data/featuredNotes';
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

function openNote(slug: string) {
  router.push(`/mars/${slug}`);
}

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

    <ul v-else class="sat-links" aria-label="Featured Mars Note Satellites">
      <li v-for="note in FEATURED_NOTES" :key="note.slug">
        <button type="button" @click="openNote(note.slug)">
          <i aria-hidden="true" />
          <span>{{ note.title }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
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

.sat-links {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sat-links button {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-height: 32px;
  padding: 2px 0;
  font: 400 13.5px/1.5 var(--font-article);
  color: #d4dfe9;
  text-align: left;
}

.sat-links button:hover {
  color: var(--accent);
}

.sat-links i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #ffd6b5;
  box-shadow: 0 0 8px #ffb99780;
}
</style>
