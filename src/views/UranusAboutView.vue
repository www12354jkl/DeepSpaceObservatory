<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { WORLDS } from '@/config/worlds';
import { profile } from '@/data/profile';
import { useFlight } from '@/composables/useFlight';
import { useOrbitalView } from '@/composables/useOrbitalView';
import { useUranusTimeline } from '@/composables/useUranusTimeline';

const props = defineProps<{ detail?: boolean; slug?: string | null }>();
const route = useRoute();
const { closeDetail } = useOrbitalView();
const { selectedMilestone, selectMilestone } = useUranusTimeline();
const { isStarMapOpen } = useFlight();
const dossierRef = ref<HTMLElement | null>(null);
const pointerMotion = window.matchMedia(
  '(min-width: 761px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
);

function moveDossier(event: PointerEvent) {
  const style = dossierRef.value?.style;
  if (!style || !pointerMotion.matches || event.pointerType !== 'mouse' || isStarMapOpen.value) return;
  style.setProperty('--dossier-x', (2 * event.clientX / window.innerWidth - 1).toFixed(3));
  style.setProperty('--dossier-y', (2 * event.clientY / window.innerHeight - 1).toFixed(3));
}

function resetDossier() {
  dossierRef.value?.style.removeProperty('--dossier-x');
  dossierRef.value?.style.removeProperty('--dossier-y');
}

watch(isStarMapOpen, (open) => {
  if (open) resetDossier();
});

onMounted(() => {
  if (!props.detail) return;
  window.addEventListener('pointermove', moveDossier, { passive: true });
  window.addEventListener('blur', resetDossier);
  document.documentElement.addEventListener('pointerleave', resetDossier);
  pointerMotion.addEventListener('change', resetDossier);
});

onBeforeUnmount(() => {
  if (!props.detail) return;
  window.removeEventListener('pointermove', moveDossier);
  window.removeEventListener('blur', resetDossier);
  document.documentElement.removeEventListener('pointerleave', resetDossier);
  pointerMotion.removeEventListener('change', resetDossier);
});

watch(() => [props.detail, route.hash] as const, async ([detail, hash]) => {
  if (!detail || !hash) return;
  await nextTick();
  document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
}, { immediate: true });
</script>

<template>
  <section v-if="!detail" class="uranus-cover" lang="en">
    <h1>Uranus</h1>
    <p class="subtitle">{{ WORLDS.uranus.intro }}</p>
    <p>{{ profile.intro }}</p>
    <RouterLink class="dossier-link" to="/uranus/profile">Enter Dossier →</RouterLink>
  </section>
  <article v-else ref="dossierRef" class="dossier" lang="en" aria-labelledby="dossier-title">
    <div class="dossier-block">
      <header class="dossier-float dossier-intro">
        <button class="dossier-link" type="button" @click="closeDetail">← Back to Orbit</button>
        <h1 id="dossier-title">Observer Dossier</h1>
        <p v-for="paragraph in profile.about" :key="paragraph">{{ paragraph }}</p>
      </header>
    </div>
    <div class="dossier-block">
      <section class="dossier-float dossier-section dossier-now" aria-labelledby="profile-now">
        <h2 id="profile-now">Now</h2>
        <p v-for="item in profile.now" :key="item">{{ item }}</p>
      </section>
    </div>
    <div class="dossier-block">
      <section class="dossier-float dossier-section dossier-instruments" aria-labelledby="profile-instruments">
        <h2 id="profile-instruments">Instruments</h2>
        <dl>
          <div v-for="item in profile.instruments" :key="item.group">
            <dt>{{ item.group }}</dt><dd>{{ item.tools }}</dd>
          </div>
        </dl>
      </section>
    </div>
    <div class="dossier-block">
      <section class="dossier-float dossier-section dossier-trajectory" aria-labelledby="profile-trajectory">
        <h2 id="profile-trajectory">Trajectory</h2>
        <ol class="dossier-years">
          <li v-for="(item, index) in profile.trajectory" :id="`uranus-year-${item.year}`" :key="item.year">
            <button type="button" :aria-pressed="index === selectedMilestone" @click="selectMilestone(index)">
              <time :datetime="item.year">{{ item.year }}</time>
              <span>{{ item.entry }}</span>
            </button>
          </li>
        </ol>
      </section>
    </div>
    <div class="dossier-block">
      <section id="signals" class="dossier-float dossier-section dossier-signals" aria-labelledby="profile-signals">
        <h2 id="profile-signals">Signals</h2>
        <ul>
          <li v-for="moon in profile.satellites" :key="moon.name">
            <a v-if="moon.href" :href="moon.href" :target="moon.signal === 'GitHub' ? '_blank' : undefined" rel="noreferrer">{{ moon.signal }}</a>
            <a v-else-if="moon.signal === 'Colophon'" :href="moon.hash">{{ moon.signal }}</a>
            <span v-else>{{ moon.signal }} <small class="pending">Not listed</small></span>
          </li>
        </ul>
      </section>
    </div>
    <div class="dossier-block">
      <p id="why-uranus" class="dossier-float colophon">{{ profile.colophon }}</p>
    </div>
  </article>
</template>

<style scoped>
h1 {
  margin: 0;
  font: 400 clamp(44px, 5.6vw, 80px)/1.03 var(--font-display);
  letter-spacing: .015em;
  text-wrap: balance;
}

.uranus-cover .subtitle {
  margin-top: 16px;
  font-style: italic;
}

.uranus-cover p {
  max-width: 36ch;
  margin: 14px 0;
  font: 400 16px/1.7 var(--font-ui);
  color: var(--text-muted);
}

.dossier-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font: italic 16px/1.25 var(--font-ui);
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: .26em;
}

.dossier {
  display: grid;
  gap: clamp(14px, 2.1svh, 28px);
  max-width: 710px;
  padding: 0 0 18px;
  color: #cfdae7;
  font: 400 15.5px/1.46 var(--font-ui);
  text-shadow: 0 1px 8px #04070e, 0 1px 18px #04070e;
}

.dossier .dossier-link {
  min-height: 36px;
}

.dossier-float {
  min-width: 0;
  margin-inline-start: var(--stagger, 0px);
}

.dossier-block { min-width: 0; }

@media (prefers-reduced-motion: no-preference) {
  .dossier-block:nth-child(2) { --drop-order: 1; }
  .dossier-block:nth-child(3) { --drop-order: 2; }
  .dossier-block:nth-child(4) { --drop-order: 3; }
  .dossier-block:nth-child(5) { --drop-order: 4; }
  .dossier-block:nth-child(6) { --drop-order: 5; }

  :global(.orbit-detail-enter-active .dossier-block) {
    animation: dossier-drop-in 480ms both;
    animation-delay: calc(var(--drop-order, 0) * 42ms);
  }

  :global(.orbit-detail-leave-active .dossier-block) {
    animation: dossier-drop-out 360ms both cubic-bezier(.48, .02, .86, .52);
    animation-delay: calc((5 - var(--drop-order, 0)) * 27ms);
  }
}

@keyframes dossier-drop-in {
  from {
    opacity: 0;
    transform: translateY(-52px);
    animation-timing-function: cubic-bezier(.48, .07, .78, .46);
  }
  73% {
    opacity: 1;
    transform: translateY(5px);
    animation-timing-function: ease-out;
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes dossier-drop-out {
  from { opacity: 1; transform: translateY(0); }
  36% { opacity: .96; }
  to { opacity: 0; transform: translateY(70px); }
}

.dossier-intro {
  --stagger: clamp(10px, 3vw, 54px);
  --depth: 5px;
  --rest-tilt: -.3deg;
  --float-height: 2px;
  --float-phase: -2s;
}

.dossier h1 {
  margin: 2px 0 10px;
  color: var(--text-primary);
  font-size: clamp(34px, 4.2vw, 62px);
}

.dossier p {
  max-inline-size: 60ch;
  margin: 0;
}

.dossier p + p { margin-top: 5px; }

.dossier-now {
  --stagger: clamp(28px, 6.2vw, 102px);
  --depth: 11px;
  --rest-tilt: .45deg;
  --float-height: 4px;
  --float-phase: -5.4s;
}

.dossier-instruments {
  --stagger: clamp(20px, 4.3vw, 76px);
  --depth: 7px;
  --rest-tilt: -.4deg;
  --float-height: 3px;
  --float-phase: -1.1s;
}

.dossier-trajectory {
  --stagger: clamp(12px, 2.4vw, 42px);
  --depth: 12px;
  --rest-tilt: .35deg;
  --float-phase: -6.3s;
}

.dossier-signals {
  --stagger: clamp(4px, .8vw, 16px);
  --depth: 8px;
  --rest-tilt: -.35deg;
  --float-phase: -3.6s;
}

.dossier-section h2 {
  margin: 0 0 5px;
  color: var(--accent);
  font: 500 13px/1.45 var(--font-ui);
  letter-spacing: .18em;
  text-transform: uppercase;
}

.dossier-section dl, .dossier-section dd, .dossier-section ul {
  margin: 0;
}

.dossier-section dl div {
  display: grid;
  grid-template-columns: var(--term-width) minmax(0, 1fr);
  gap: 0 16px;
}

.dossier-instruments dl { --term-width: 9.2rem; }
.dossier-section dt {
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.dossier-section ul {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 20px;
  list-style: none;
  padding: 0;
}

.dossier-section a {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: .2em;
}

.dossier-years {
  margin: 0;
  padding: 0;
  list-style: none;
}

.dossier-years li { scroll-margin-block: 18px; }

.dossier-years button {
  position: relative;
  display: grid;
  grid-template-columns: 3rem minmax(0, 1fr);
  column-gap: 16px;
  align-items: baseline;
  width: 100%;
  min-height: 26px;
  padding: 1px 6px 1px 0;
  border: 0;
  color: inherit;
  text-align: left;
}

.dossier-years time { font-variant-numeric: tabular-nums; }

.dossier-years button[aria-pressed="true"] {
  color: var(--accent);
  text-shadow: 0 0 13px #9cd8db60;
}

.dossier-years button[aria-pressed="true"]::before {
  content: '';
  position: absolute;
  top: 13px;
  left: -13px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 7px var(--accent);
}

.pending {
  padding-inline-start: 4px;
  color: var(--text-muted);
  font-size: 13px;
}

.dossier .colophon {
  --depth: 5px;
  --rest-tilt: .2deg;
  --float-height: 2px;
  color: var(--text-muted);
  font-style: italic;
}

#signals, #why-uranus {
  scroll-margin-top: 24px;
}

@media (min-width: 761px) and (prefers-reduced-motion: no-preference) {
  .dossier-float {
    transform: perspective(950px)
      translate3d(calc(var(--dossier-x, 0) * var(--depth)), calc(var(--dossier-y, 0) * var(--depth) * .58), 0)
      rotateX(calc(var(--dossier-y, 0) * -1.3deg))
      rotateY(calc(var(--dossier-x, 0) * 2.1deg))
      rotateZ(calc(var(--rest-tilt, 0deg) + var(--dossier-x, 0) * 1.15deg - var(--dossier-y, 0) * .45deg));
    transform-origin: left center;
    transition: transform 520ms cubic-bezier(.18, .72, .28, 1);
    animation: dossier-float 7.2s ease-in-out var(--float-phase, -2.7s) infinite alternate;
  }

  .dossier-float:focus-within { animation-play-state: paused; }
}

@keyframes dossier-float {
  from { translate: 0 calc(var(--float-height, 4px) * -1); }
  to { translate: 0 var(--float-height, 4px); }
}

@media (max-width: 760px) {
  .dossier { gap: 26px; padding-bottom: 38px; }
  .dossier-float { --stagger: 0px; }
  .dossier-instruments dl { --term-width: 7.75rem; }
}

@media (max-width: 440px) {
  .dossier-instruments dl div {
    grid-template-columns: 1fr;
    margin-bottom: 5px;
  }
}
</style>
