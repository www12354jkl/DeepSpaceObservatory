<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { WORLDS } from '@/config/worlds';
import { profile } from '@/data/profile';
import { useFlight } from '@/composables/useFlight';
import { useOrbitalView } from '@/composables/useOrbitalView';
import { useUranusChapters } from '@/composables/useUranusChapters';

const props = defineProps<{ detail?: boolean; slug?: string | null }>();
const route = useRoute();
const { closeDetail } = useOrbitalView();
const { selectedChapter, selectChapter, preview, chapterEvents, clearPreview, signal, anchor } = useUranusChapters();
const { isStarMapOpen } = useFlight();
const dossierRef = ref<HTMLElement | null>(null);
const heading = ref<HTMLElement | null>(null);
const chapter = computed(() => profile.chapters[selectedChapter.value]!);
const direction = ref(1);
const moon = computed(() => signal.value === null ? null : profile.satellites[signal.value]);
let observer: ResizeObserver | undefined;

function measureHeading() {
  const box = heading.value?.getBoundingClientRect();
  if (box) anchor.value = { x: box.left - 18, y: box.top + box.height * .54, top: box.top };
}

function onIndexKey(event: KeyboardEvent) {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  event.preventDefault();
  const count = profile.chapters.length;
  selectChapter((selectedChapter.value + step + count) % count);
  dossierRef.value?.querySelectorAll<HTMLButtonElement>('nav button')[selectedChapter.value]?.focus();
}

watch(selectedChapter, (next, previous) => {
  direction.value = next > previous ? 1 : -1;
});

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
  if (open) {
    clearPreview();
    resetDossier();
  }
});

onMounted(() => {
  if (!props.detail) return;
  observer = new ResizeObserver(measureHeading);
  if (heading.value) observer.observe(heading.value);
  window.addEventListener('resize', measureHeading);
  dossierRef.value?.parentElement?.addEventListener('scroll', measureHeading);
  window.addEventListener('pointermove', moveDossier, { passive: true });
  window.addEventListener('blur', resetDossier);
  document.documentElement.addEventListener('pointerleave', resetDossier);
  pointerMotion.addEventListener('change', resetDossier);
});

onBeforeUnmount(() => {
  if (!props.detail) return;
  observer?.disconnect();
  window.removeEventListener('resize', measureHeading);
  dossierRef.value?.parentElement?.removeEventListener('scroll', measureHeading);
  clearPreview();
  anchor.value = null;
  signal.value = null;
  window.removeEventListener('pointermove', moveDossier);
  window.removeEventListener('blur', resetDossier);
  document.documentElement.removeEventListener('pointerleave', resetDossier);
  pointerMotion.removeEventListener('change', resetDossier);
});

watch(() => route.hash, async (hash) => {
  if (!props.detail || route.path !== '/uranus/profile') return;
  selectChapter(hash === '#why-uranus' ? 3 : 0);
  const index = profile.satellites.findIndex(item => item.hash === hash);
  if (index >= 0) {
    await nextTick();
    dossierRef.value?.querySelectorAll<HTMLElement>('footer [data-signal]')[index]?.focus();
  }
}, { immediate: true });
</script>

<template>
  <section v-if="!detail" class="uranus-cover" lang="en">
    <h1>Uranus</h1>
    <p class="subtitle">{{ WORLDS.uranus.intro }}</p>
    <p>{{ profile.intro }}</p>
    <RouterLink class="dossier-link orbit-action" to="/uranus/profile">
      <svg class="optic" viewBox="-22 -22 44 44" fill="none" stroke="currentColor" aria-hidden="true">
        <circle r="13" opacity=".4" stroke-dasharray="1 3.08" />
        <path d="M-19 0h9M19 0h-9M0 -19v9M0 19v-9" opacity=".8" />
        <g class="iris">
          <circle r="17" stroke-dasharray="18.7 8" transform="rotate(13)" />
          <circle cx="17" r="1.8" fill="currentColor" stroke="none" />
        </g>
        <path fill="currentColor" stroke="none" d="M0 -8 Q1 -1 7 0 Q1 1 0 8 Q-1 1 -7 0 Q-1 -1 0 -8" />
      </svg>
      Enter Dossier
      <svg class="arrow" viewBox="0 0 36 14" aria-hidden="true"><path d="M1 7h32M26 1l7 6-7 6"/></svg>
    </RouterLink>
  </section>
  <article v-else ref="dossierRef" class="dossier" lang="en" aria-label="Observer profile"
    :style="{ '--dir': direction }">
    <nav aria-label="Profile chapters" :style="{ '--chapter': selectedChapter }" @keydown="onIndexKey">
      <button v-for="(item, i) in profile.chapters" :key="item.name"
        :aria-current="selectedChapter === i ? 'true' : undefined"
        :class="{ targeting: preview === i }" v-on="chapterEvents(i)" @click="selectChapter(i)">
        <span aria-hidden="true">0{{ i + 1 }}</span>{{ item.name }}
      </button>
      <i class="cursor" aria-hidden="true" />
    </nav>

    <div class="page" aria-live="polite" aria-atomic="true">
      <div class="numeral" aria-hidden="true"><span :key="chapter.mark">{{ chapter.mark }}</span></div>
      <div ref="heading" class="heading">
        <Transition name="chapter">
          <h1 :key="chapter.name">{{ chapter.title }}</h1>
        </Transition>
      </div>
      <div class="copy">
        <Transition name="chapter">
          <div :key="chapter.name">
            <p class="epigraph">{{ chapter.line }}</p>
            <p>{{ chapter.body }}</p>
          </div>
        </Transition>
      </div>
    </div>

    <footer id="signals" @focusout="signal = null">
      <template v-for="(satellite, i) in profile.satellites" :key="satellite.name">
        <component :is="satellite.href ? 'a' : 'button'" data-signal
          :class="{ transmitting: signal === i }"
          :href="satellite.href || undefined"
          :target="satellite.href?.startsWith('https:') ? '_blank' : undefined"
          :rel="satellite.href?.startsWith('https:') ? 'noopener noreferrer' : undefined"
          :title="satellite.detail ?? undefined"
          :aria-label="satellite.detail ? `${satellite.signal}: ${satellite.detail}` : satellite.signal + (!satellite.href && satellite.hash !== '#why-uranus' ? ' (not listed)' : '')"
          @pointerenter="signal = i" @focus="signal = i"
          @pointerleave="signal = null"
          @click="signal = i; if (satellite.hash === '#why-uranus') selectChapter(3)">
          <i aria-hidden="true" />{{ satellite.signal }}
        </component>
      </template>
      <button class="back orbit-action" @pointerenter="signal = null" @click="closeDetail">
        <svg class="arrow" viewBox="0 0 36 14" aria-hidden="true"><path d="M35 7H3M10 1L3 7l7 6"/></svg>
        Back to Orbit
      </button>
      <small v-if="moon" aria-live="polite">
        {{ moon.name }} ·
        <span class="signal-detail">{{ moon.detail ?? (!moon.href && moon.signal !== 'Colophon' ? 'Not listed' : moon.signal) }}</span>
      </small>
    </footer>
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
  margin-top: 9px;
  padding: 6px 22px 6px 13px;
  gap: 14px;
  font: 400 18px/1.25 var(--font-ui);
  text-decoration: none;
}
.optic {
  width: 40px;
  color: #b6f1f3;
  filter: drop-shadow(0 0 5px #83e8f75e);
}
.iris { transition: transform .72s cubic-bezier(.17,.78,.23,1); }
.dossier-link:is(:hover, :focus-visible) .iris { transform: rotate(135deg) scale(.92); }

.dossier {
  width: min(100% - 4vw, 45vw, 800px);
  margin-left: 4vw;
  padding: max(10px, 15svh - 88px) 0 clamp(18px, 3.5svh, 40px);
  color: #d5e2ed;
  font: 400 clamp(17px, 1.46vw, 23px)/1.55 var(--font-ui);
  text-shadow: 0 2px 12px #020711;
}
nav, footer {
  position: relative;
  display: flex;
  align-items: center;
  font-size: clamp(15px, 1.25vw, 20px);
}
nav { border-bottom: 1px solid #adc8eb42; }
button, footer a {
  color: #a1b5cc;
  padding: 0;
  min-height: 44px;
  background: none;
  border: none;
  cursor: pointer;
  font: inherit;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  transition: color .25s;
}
/* The two orbital actions share a pair of open, inward-moving brackets. */
.orbit-action {
  --corner: #b7eaf099;
  position: relative;
  display: inline-flex;
  align-items: center;
  color: #d3f5fa;
  background: linear-gradient(100deg, #98eeff14, #92c2fa08);
  transition: color .22s, box-shadow .24s, transform .18s;
}
.orbit-action::before, .orbit-action::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.orbit-action::before {
  border-block: 1px solid #abe5fa40;
  background: linear-gradient(110deg, transparent 35%, #c3f8ff38 50%, transparent 65%) 100% 0 / 320% 100% no-repeat;
}
.orbit-action::after {
  background:
    linear-gradient(var(--corner) 0 0) left top / 9px 1px,
    linear-gradient(var(--corner) 0 0) left bottom / 9px 1px,
    linear-gradient(var(--corner) 0 0) right top / 9px 1px,
    linear-gradient(var(--corner) 0 0) right bottom / 9px 1px;
  background-repeat: no-repeat;
  border-inline: 1px solid var(--corner);
  transition: transform .35s cubic-bezier(.18,.85,.2,1);
}
.arrow {
  width: 31px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  transition: translate .34s;
}
.orbit-action:is(:hover, :focus-visible) {
  --corner: #c5faff;
  box-shadow: inset 0 0 18px #9beaff1a, 0 0 15px #80eaff0c;
  color: #f4ffff;
}
.orbit-action:is(:hover, :focus-visible)::after { transform: scale(.955,.88); }
.orbit-action:is(:hover, :focus-visible)::before { animation: sweep .68s both; }
.orbit-action:is(:hover, :focus-visible) .arrow { translate: 4px; }
.orbit-action:active { transform: scale(.96); background-color: #bcf8ff26; }
@keyframes sweep { to { background-position: 0 0; } }

nav button {
  flex: 1 1 0;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  padding: 5px 0 13px;
}
nav button span {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #8397b4;
  font: 10px/1.2 ui-monospace, monospace;
  letter-spacing: .08em;
  transition: color .25s;
}
nav button span::before, nav button span::after {
  content: '';
  width: 8px;
  height: 1px;
  background: currentColor;
  opacity: .45;
  transition: transform .34s;
}
nav button:is([aria-current], .targeting), footer .transmitting { color: #f2fbff; }
nav button:is([aria-current], .targeting) span { color: #b7f5ff; }
nav button.targeting span::before { transform: translateX(4px); }
nav button.targeting span::after { transform: translateX(-4px); }
nav button:active span { text-shadow: 0 0 7px #8eefff; }
.cursor {
  position: absolute;
  bottom: -1px;
  left: 0;
  width: 25%;
  height: 1px;
  background: linear-gradient(90deg, transparent, #bbf3ff 45% 55%, transparent);
  filter: drop-shadow(0 0 5px #6deaff);
  transform: translateX(calc(var(--chapter) * 100%));
  transition: transform .48s cubic-bezier(.22,.8,.2,1);
  pointer-events: none;
}
.cursor::after {
  content: '';
  position: absolute;
  inset: -4px auto auto 50%;
  width: 9px;
  height: 9px;
  translate: -50% 0;
  background: #e2fcff;
  clip-path: polygon(50% 0,65% 35%,100% 50%,65% 65%,50% 100%,35% 65%,0 50%,35% 35%);
}
.page {
  padding: clamp(20px, 7svh, 104px) 0 4svh;
  min-height: 55svh;
  animation: drift 8s ease-in-out infinite alternate;
}
.numeral {
  color: #a6c9e13d;
  font: 400 italic clamp(78px, 10.2vw, 190px)/.9 var(--font-display);
  letter-spacing: -.035em;
  text-shadow: none;
  margin: 0 0 .03em -.035em;
  transform: translate(calc(var(--dossier-x, 0) * 4px), calc(var(--dossier-y, 0) * 4px));
}
.numeral span { display: block; animation: develop .65s both; }
.heading, .copy { position: relative; }
.heading, .copy, .numeral { transition: transform .7s ease-out; }
.heading, .copy {
  transform: translate(calc(var(--dossier-x, 0) * 8px), calc(var(--dossier-y, 0) * 7px));
}
.heading h1 {
  color: #f0f7ff;
  font-size: clamp(35px, 5.36vw, 90px);
  line-height: 1.06;
  letter-spacing: -.01em;
}
.copy p { max-width: 54ch; margin: 0; }
.copy .epigraph {
  color: #b2cee0;
  margin: .55em 0 .85em;
  font-size: 1.22em;
  line-height: 1.28;
  font-style: italic;
}
footer {
  border-top: 1px solid #adc8eb30;
  padding-top: 14px;
  gap: 0 clamp(12px, 1.65vw, 32px);
}
footer [data-signal] { gap: .48em; }
footer i {
  width: .68em;
  height: .68em;
  border-radius: 50%;
  border: 1px solid #a8ccdfb0;
  box-shadow: inset .22em -.07em #b5dceb;
  transition: box-shadow .28s, rotate .4s;
}
footer [data-signal]:nth-child(2) i { box-shadow: inset .34em 0 #b5dceb; }
footer [data-signal]:nth-child(3) i { box-shadow: inset -.24em -.07em #b5dceb; }
footer [data-signal].transmitting i {
  rotate: 35deg;
  box-shadow: inset 0 0 0 .4em #d7fcff, 0 0 10px #88eaffaa;
}
footer .back {
  margin-left: auto;
  padding: 0 15px;
  gap: .6em;
  --corner: #b7eaf063;
  background: transparent;
}
.back .arrow { width: 23px; }
.back:is(:hover, :focus-visible) .arrow { translate: -4px; }
footer small {
  position: absolute;
  top: 100%;
  font: 11px/1.5 ui-monospace, monospace;
  letter-spacing: .09em;
  text-transform: uppercase;
  color: #9dc9de;
}
footer small .signal-detail {
  text-transform: none;
  letter-spacing: .04em;
  color: #c8e9f8;
}
.chapter-leave-active {
  position: absolute;
  width: 100%;
  top: 0;
  animation: depart .21s both;
}
.chapter-enter-active { animation: arrive .48s .14s both; }
.copy .chapter-enter-active { animation-delay: .21s; }
.copy > div { display: flow-root; }
@keyframes depart {
  to { opacity: 0; transform: translate(calc(-20px * var(--dir)), calc(4px * var(--dir))); }
}
@keyframes arrive {
  from { opacity: 0; transform: translate(calc(28px * var(--dir)), calc(-6px * var(--dir))); }
}
@keyframes develop { from { opacity: 0; transform: translateY(8px); } }
@keyframes drift { from { translate: 0 -3px; } to { translate: 0 3px; } }
@media (max-width: 980px) {
  nav, footer { font-size: 14px; }
  footer { gap: 0 10px; }
  footer .back { padding: 0 10px; gap: 5px; }
  .dossier { margin-left: 2vw; width: calc(100% - 2vw); }
}
@media (max-width: 880px) and (min-width: 761px), (max-width: 460px) {
  footer { flex-wrap: wrap; justify-content: space-between; gap: 0; padding-top: 4px; }
  footer .back { flex-basis: 100%; justify-content: center; margin-top: 6px; }
  footer small { margin-top: 6px; }
}
@media (min-width: 761px) and (max-height: 700px) {
  .page { min-height: 44svh; padding: clamp(16px, 4.5svh, 48px) 0 3svh; }
}
@media (max-width: 760px) {
  .dossier { width: 100%; padding: 0 0 38px; margin: 0; font-size: 17px; }
  .page { min-height: 0; padding: 4svh 0; animation: none; }
  .numeral { font-size: clamp(74px, 20vw, 100px); }
  .heading h1 { font-size: clamp(36px, 10.3vw, 60px); }
  nav { font-size: clamp(12px, 3.45vw, 17px); }
  .dossier-link { margin-top: 0; padding-block: 2px; font-size: 16px; }
}
@media (max-width: 360px) {
  nav { font-size: 11.5px; }
  nav button span { gap: 6px; }
}
@media (prefers-reduced-motion: reduce) {
  .dossier :is(.page, .numeral span, .chapter-enter-active, .chapter-leave-active) { animation: none; }
  .dossier *, .dossier *::before, .dossier *::after,
  .orbit-action, .orbit-action *, .orbit-action::after { transition: none !important; }
  .orbit-action:is(:hover, :focus-visible)::before { animation: none; }
}
</style>
