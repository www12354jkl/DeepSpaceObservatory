<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useTokenTelemetry } from '@/composables/useTokenTelemetry';
import { useOrbitalView } from '@/composables/useOrbitalView';
import { useFlight } from '@/composables/useFlight';
import { combine, windowDays } from '@/data/telemetry';
import { compact, exact, modelColor, parts, share, zero } from '@/data/tokenDisplay';
import type { PlotFrame } from '@/data/telemetryPlot';
import TokenCurve from '@/components/TokenCurve.vue';

const emit = defineEmits<{ plot: [frame: PlotFrame | null] }>();
const { data, failed, refresh } = useTokenTelemetry();
const { closeDetail } = useOrbitalView();
const { isStarMapOpen } = useFlight();
const route = useRoute();
const router = useRouter();
const range = computed(() => ([7, 90].includes(Number(route.query.days)) ? Number(route.query.days) : 30));
const models = computed(() => route.query.view === 'models');
const choosing = ref(false);
const windowed = computed(() => (data.value ? windowDays(data.value, range.value) : []));
const dates = computed(() => windowed.value.map((d) => d.date));
const records = computed(() => windowed.value.flatMap(({ day }) => (day ? [day] : [])));
const total = computed(() => combine(records.value.map((d) => d.usage)));
const choices = computed(() => {
  // Keep a selected model when a shorter period has no activity for it.
  const names = [...new Set(records.value.flatMap((d) => Object.keys(d.models)))];
  for (const id of [route.query.model, route.query.compare]) {
    if (typeof id === 'string' && !names.includes(id) && data.value?.days.some((d) => Object.hasOwn(d.models, id)))
      names.push(id);
  }
  const colors = new Map<string, number>();
  return names
    .map((name) => ({ name, usage: combine(records.value.map((d) => d.models[name] ?? zero)) }))
    .sort((a, b) => b.usage.total - a.usage.total)
    .map((row) => {
      const family = modelColor(row.name, 0);
      const idx = colors.get(family) ?? 0;
      colors.set(family, idx + 1);
      return { ...row, color: modelColor(row.name, idx) };
    });
});
const selected = computed(() => {
  if (!models.value) return [];
  const items = choices.value.filter((m) => m.name === route.query.model);
  const other = choices.value.find((m) => m.name === route.query.compare);
  if (items[0] && other && other !== items[0]) {
    const alternate =
      modelColor(other.name, 1) === items[0].color ? modelColor(other.name, 0) : modelColor(other.name, 1);
    items.push(other.color === items[0].color ? { ...other, color: alternate } : other);
  }
  return items;
});
const comparing = computed(() => selected.value.length === 2);
const listOpen = computed(() => models.value && (choosing.value || !selected.value.length));
const series = computed(() =>
  selected.value.length
    ? selected.value.map((m) => ({
        name: m.name,
        color: m.color,
        rows: windowed.value.map(({ day }) => (day ? (day.models[m.name] ?? zero) : null)),
      }))
    : [{ name: 'All models', color: '#ffd38d', rows: windowed.value.map((d) => d.day?.usage ?? null) }],
);
const breakdown = computed(() => parts(selected.value[0]?.usage ?? total.value));
const stats = computed(() => {
  const d = data.value!;
  if (comparing.value)
    return [
      ...selected.value.map((m) => ({ label: m.name, value: m.usage.total, color: m.color })),
      {
        label: 'Difference',
        value: Math.abs(selected.value[0].usage.total - selected.value[1].usage.total),
        color: '',
      },
    ];
  const one = selected.value[0];
  if (one)
    return [
      { label: 'Today', value: d.days.find((v) => v.date === d.asOf)?.models[one.name]?.total ?? 0, color: '' },
      { label: range.value + 'D Tokens', value: one.usage.total, color: one.color },
      { label: 'Model share', value: share(one.usage.total, total.value.total), color: '' },
    ];
  return [
    { label: 'Today', value: d.today.total, color: '' },
    { label: 'This month', value: d.month.total, color: '' },
    { label: 'All time · recorded', value: d.allTime.total, color: '' },
  ];
});
const asOf = computed(
  () =>
    data.value &&
    new Intl.DateTimeFormat('en-GB', {
      timeZone: data.value.timeZone,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(data.value.updatedAt)),
);
const arcs = computed(() => {
  const n = total.value.total;
  if (!n) return [];
  let offset = 0;
  const sorted = choices.value.filter((m, i) => i < 6 && m.usage.total / n >= 0.02);
  const rest = n - sorted.reduce((s, m) => s + m.usage.total, 0);
  const groups = sorted.map((m) => ({ name: m.name, color: m.color, amount: m.usage.total }));
  if (rest) groups.push({ name: 'Others', color: '#a8a7b3', amount: rest });
  return groups.map((m) => {
    const length = (100 * m.amount) / n;
    const arc = { ...m, offset, length };
    offset += length;
    return arc;
  });
});
function select(view: boolean, model?: string, compare?: string, days = range.value) {
  choosing.value = false;
  void router.replace({ query: { days: String(days), view: view ? 'models' : undefined, model, compare } });
}
function changeRange(days: number) {
  select(models.value, selected.value[0]?.name, selected.value[1]?.name, days);
}
function choose(name: string) {
  if (choosing.value) select(true, selected.value[0]?.name, name);
  else select(true, name);
}
function dismiss(e: KeyboardEvent) {
  if (e.key === 'Escape' && choosing.value && !isStarMapOpen.value) {
    e.preventDefault();
    choosing.value = false;
  }
}
onMounted(() => window.addEventListener('keydown', dismiss, true));
onBeforeUnmount(() => window.removeEventListener('keydown', dismiss, true));
</script>

<template>
  <main class="telemetry-screen">
    <section class="headline">
      <div class="eyebrow">Saturn　/　B Ring <span>·</span> {{ data ? data.source + ' data' : 'Linking' }}</div>
      <h1>Token Telemetry</h1>
      <div class="filters">
        <div class="tabs">
          <button :aria-pressed="!models" @click="select(false)">Overview</button>
          <button :aria-pressed="models" @click="select(true)">Models</button>
        </div>
        <div class="tabs range" :style="{ '--step': [7, 30, 90].indexOf(range) }">
          <button v-for="n in [7, 30, 90]" :key="n" :aria-pressed="range === n" @click="changeRange(n)">
            {{ n }}D
          </button>
        </div>
      </div>
      <div v-if="failed" class="warning" role="status">
        {{ data?.source === 'local' ? 'Data stale' : 'Local data unavailable' }}
        <button @click="refresh">Retry ↻</button>
      </div>
    </section>
    <template v-if="data">
      <section v-if="listOpen" class="distribution">
        <div class="orbit">
          <svg viewBox="-60 -60 120 120" aria-label="Model share">
            <circle r="57" stroke="#ffda9944" stroke-width=".6" stroke-dasharray=".4 2" />
            <circle r="47" stroke="#ffda9955" stroke-width=".35" />
            <circle
              v-for="arc in arcs"
              :key="arc.name"
              r="52"
              pathLength="100"
              stroke-width="2.7"
              :stroke="arc.color"
              :stroke-dasharray="Math.max(0, arc.length - 0.6) + ' 100'"
              :stroke-dashoffset="-arc.offset"
            >
              <title>{{ arc.name }} · {{ share(arc.amount, total.total) }}</title>
            </circle>
          </svg>
          <small>{{ range }}D Tokens</small>
          <strong>{{ compact(total.total) }}</strong>
          <small v-if="arcs.at(-1)?.name === 'Others'">Others {{ share(arcs.at(-1)!.amount, total.total) }}</small>
        </div>
        <div class="catalogue">
          <div class="list-head">
            <small>{{ choosing ? 'Compare with' : 'Model distribution' }} · {{ choices.length }}</small>
            <button v-if="choosing" @click="choosing = false">Cancel ×</button>
          </div>
          <div class="list">
            <button
              v-for="m in choices"
              :key="m.name"
              :disabled="choosing && selected[0]?.name === m.name"
              :title="m.name + ' · ' + exact(m.usage.total)"
              @click="choose(m.name)"
            >
              <i :style="{ color: m.color }">◆</i>
              <span>{{ m.name }}</span
              ><span>{{ compact(m.usage.total) }}</span>
              <span :style="{ color: m.color }">{{ share(m.usage.total, total.total) }}</span>
            </button>
            <p v-if="!choices.length">No records in this period.</p>
          </div>
        </div>
      </section>
      <template v-else>
        <div v-if="models" class="series">
          <button
            v-for="(s, i) in selected"
            :key="s.name"
            :style="{ color: s.color }"
            :title="s.name"
            @click="select(true)"
          >
            {{ i ? '●' : '◆' }} {{ s.name }}
          </button>
          <button v-if="comparing" @click="select(true, selected[0].name)">Remove ×</button>
          <button v-else :disabled="choices.length < 2" @click="choosing = true">+ Compare</button>
          <button @click="select(true)">All models ↗</button>
        </div>
        <TokenCurve :series="series" :dates="dates" @plot="emit('plot', $event)" />
      </template>
      <section class="readout">
        <div class="metrics">
          <div
            v-for="m in stats"
            :key="m.label"
            tabindex="0"
            :aria-label="m.label + ' ' + (typeof m.value === 'number' ? exact(m.value) : m.value)"
            :data-full="m.label + ' · ' + (typeof m.value === 'number' ? exact(m.value) : m.value)"
          >
            <small :style="{ color: m.color }">{{ m.label }}</small>
            <strong :key="m.value">{{ typeof m.value === 'number' ? compact(m.value) : m.value }}</strong>
          </div>
        </div>
        <div v-if="!comparing" class="mix" :key="range">
          <small>{{ range }}D</small>
          <div class="bar">
            <i v-for="b in breakdown" :key="b.label" :style="{ flex: b.value ?? 0, background: b.color }" />
          </div>
          <span v-for="b in breakdown" :key="b.label" :title="exact(b.value)"
            ><b :style="{ color: b.color }">●</b> {{ b.label }} {{ compact(b.value) }}</span
          >
        </div>
        <div v-else class="mix">Comparison · {{ range }} days · Shared scale</div>
        <div class="stamp">
          <span>{{ records.length }}/{{ range }} days recorded</span><span>{{ asOf }} · {{ data.timeZone }}</span>
        </div>
      </section>
    </template>
    <button class="return" @click="closeDetail">←　Return to Orbit <kbd>Esc</kbd></button>
  </main>
</template>

<style scoped>
.telemetry-screen {
  position: fixed;
  inset: 0;
  z-index: 4;
  overflow: hidden;
  color: #fff4e1;
  --gold: #f8d394;
  background: linear-gradient(0deg, #03060b 0%, #03060bf5 13%, #03060bd9 20%, transparent 31%);
  text-shadow: 0 1px 6px #03070d;
}
.headline {
  position: absolute;
  left: var(--gutter);
  top: max(76px, 11.6%);
  z-index: 1;
}
.eyebrow,
small,
.stamp {
  font: 11px/1.35 var(--mono);
  letter-spacing: 0.15em;
  color: var(--gold);
  text-transform: uppercase;
}
.eyebrow {
  display: flex;
  align-items: center;
  gap: 13px;
  letter-spacing: 0.19em;
}
.eyebrow::before {
  content: '';
  width: 30px;
  height: 1px;
  background: currentColor;
}
h1 {
  margin: 8px 0 10px;
  font: 400 clamp(40px, min(5.15vw, 7.6vh), 88px)/1 var(--font-display);
  letter-spacing: 0.01em;
}
.filters,
.tabs,
.series,
.mix,
.metrics,
.stamp,
.list-head {
  display: flex;
  align-items: center;
}
.tabs {
  gap: clamp(16px, 1.8vw, 32px);
}
button {
  color: #d9d6d2;
  padding: 0;
  transition:
    color 0.22s,
    border-color 0.22s;
}
.tabs button {
  position: relative;
  padding: 6px 0;
  font: clamp(16px, 1.32vw, 21px) var(--font-ui);
}
.tabs button::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: var(--gold);
  box-shadow: 0 0 6px #facb68;
  transform: scaleX(0);
  transition: transform 0.25s;
}
.tabs button[aria-pressed='true'] {
  color: var(--gold);
}
.tabs button[aria-pressed='true']::after {
  transform: scaleX(1);
}
.range {
  position: relative;
  --distance: clamp(16px, 1.8vw, 32px);
}
.range button {
  width: 34px;
}
.range button::after {
  display: none;
}
.range::after {
  content: '';
  position: absolute;
  height: 1px;
  bottom: 0;
  right: 0;
  width: 34px;
  background: var(--gold);
  box-shadow: 0 0 6px #facb68;
  transform: translateX(calc((var(--step) - 2) * (34px + var(--distance))));
  transition: transform 0.35s cubic-bezier(0.22, 0.75, 0.2, 1);
}
.range::before {
  content: '';
  height: 16px;
  width: 1px;
  background: #efd4a36b;
  margin-left: clamp(16px, 1.8vw, 32px);
}
.warning {
  font: 12px var(--mono);
  color: #ffd197;
}
.warning button {
  text-decoration: underline;
}
.series {
  position: absolute;
  top: 20%;
  right: var(--gutter);
  gap: 12px;
  flex-wrap: wrap;
  max-width: 42%;
  justify-content: flex-end;
  z-index: 2;
}
.series button {
  font: 13px var(--mono);
  overflow-wrap: anywhere;
}
.series button:last-child {
  color: #ebd3a3;
}
.readout {
  position: absolute;
  inset: auto var(--gutter) 2.6%;
  border-top: 1px solid #e2b97877;
  padding-top: 2vh;
}
.metrics {
  width: 72%;
  justify-content: space-between;
  gap: 12px;
}
.metrics > div {
  position: relative;
  min-width: 0;
}
.metrics > div::after {
  display: none;
  position: absolute;
  bottom: 100%;
  left: 0;
  background: #0c0f14;
  border: 1px solid #fbe4a64d;
  padding: 6px 8px;
  font: 12px var(--mono);
  width: max-content;
  max-width: 200px;
  overflow-wrap: anywhere;
  z-index: 2;
  content: attr(data-full);
}
.metrics > div:is(:hover, :focus)::after {
  display: block;
}
.metrics small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
strong {
  display: block;
  font: 400 clamp(30px, min(3.5vw, 5.6vh), 62px)/1.1 var(--font-display);
  margin-top: 3px;
  font-variant-numeric: lining-nums;
}
.mix {
  gap: 18px;
  font: 13px var(--font-ui);
  color: #dfdcd2;
  margin-top: 1.3vh;
  letter-spacing: 0.02em;
}
.mix b {
  font-size: 9px;
}
.bar {
  display: flex;
  gap: 2px;
  width: clamp(70px, 11vw, 196px);
  height: 3px;
}
.stamp {
  justify-content: space-between;
  margin-top: 1.5vh;
  color: #a8afbc;
  font-size: 10px;
  letter-spacing: 0.1em;
}
.return {
  position: absolute;
  right: var(--gutter);
  bottom: 8%;
  display: flex;
  align-items: center;
  gap: 14px;
  border: 1px solid #ddb779aa;
  padding: 10px 16px;
  border-radius: 6px;
  color: #ffe7bd;
  font: 16px var(--font-ui);
  background: #090a0c90;
}
.return:hover {
  border-color: var(--gold);
}
kbd {
  font: 11px var(--mono);
  border: 1px solid #edcb895e;
  border-radius: 4px;
  padding: 2px 5px;
}
.distribution {
  position: absolute;
  inset: 30% var(--gutter) 24%;
  display: flex;
  gap: 5vw;
  align-items: center;
  justify-content: center;
}
.orbit {
  height: 88%;
  max-width: 32%;
  aspect-ratio: 1;
  position: relative;
  display: grid;
  place-content: center;
  text-align: center;
}
.orbit svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  fill: none;
  transform: rotate(-90deg);
  filter: drop-shadow(0 0 5px #ffd59733);
}
.orbit strong {
  margin: 5px 0;
}
.catalogue {
  max-height: 100%;
  width: min(52%, 690px);
  display: flex;
  flex-direction: column;
  background: linear-gradient(108deg, #080e16e6, #080c12b3);
  backdrop-filter: blur(14px);
  padding: 12px 22px;
  border-block: 1px solid #deb47766;
}
.list-head {
  justify-content: space-between;
  padding: 5px 0 12px;
}
.list {
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: #d8b88666 transparent;
}
.list button {
  display: grid;
  align-items: center;
  grid-template-columns: 16px 1fr 20% 17%;
  width: 100%;
  gap: 8px;
  border-top: 1px solid #dec28d22;
  border-radius: 0;
  text-align: right;
  padding: 11px 9px;
  font: 14px var(--mono);
}
.list button span:first-of-type {
  text-align: left;
  overflow-wrap: anywhere;
}
.list button:hover,
.list button:focus-visible {
  background: #ffe5b310;
  outline-offset: -2px;
}
.list button:disabled {
  opacity: 0.4;
}
.list i {
  font-size: 10px;
  font-style: normal;
}
@media (prefers-reduced-motion: no-preference) {
  .headline,
  .readout,
  .return {
    animation: resolve 0.45s 0.85s backwards;
  }
  .metrics strong,
  .mix {
    animation: resolve 0.35s backwards;
  }
  .chart,
  .series,
  .distribution {
    animation: resolve 0.42s 0.12s backwards;
  }
  .telemetry-screen:not(.telemetry-leave-active) {
    animation: resolve 0.45s 0.38s backwards;
  }
}
@keyframes resolve {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .range::after,
  .tabs button::after,
  button {
    transition: none;
  }
}
@media (max-width: 1000px) {
  .series {
    max-width: 37%;
    top: 15%;
  }
  .metrics {
    width: 68%;
  }
  .list button {
    font-size: 12px;
  }
}
@media (max-width: 760px) {
  .telemetry-screen {
    background: linear-gradient(0deg, #03060b 0%, #03060be8 21%, transparent 32%);
  }
  .headline {
    top: max(105px, 13.4%);
    right: var(--gutter);
  }
  h1 {
    font-size: clamp(31px, 10.4vw, 53px);
    margin: 10px 0;
  }
  small,
  .eyebrow {
    font-size: 10px;
    letter-spacing: 0.09em;
  }
  .eyebrow {
    gap: 8px;
  }
  .tabs {
    gap: clamp(7px, 3vw, 20px);
  }
  .tabs button {
    font-size: 15px;
  }
  .range {
    --distance: clamp(7px, 3vw, 20px);
  }
  .range::before {
    margin-left: clamp(8px, 3.8vw, 18px);
  }
  .series {
    inset: 30% var(--gutter) auto;
    max-width: none;
    justify-content: flex-start;
    gap: 6px 13px;
  }
  .series button {
    font-size: 11px;
  }
  .readout {
    bottom: 8.5%;
    padding-top: 11px;
  }
  .metrics {
    width: 100%;
    gap: 8px;
  }
  .metrics small {
    font-size: 9px;
  }
  .metrics > div:last-child::after {
    left: auto;
    right: 0;
  }
  .metrics > div:nth-child(2)::after {
    left: 50%;
    transform: translateX(-50%);
  }
  strong {
    font-size: clamp(21px, 6.8vw, 36px);
  }
  .mix {
    gap: 6px;
    justify-content: space-between;
    font-size: 12px;
    position: relative;
    margin-top: 18px;
  }
  .mix small {
    display: none;
  }
  .bar {
    position: absolute;
    top: -9px;
    width: 100%;
  }
  .stamp {
    font-size: 9px;
    letter-spacing: 0;
    margin-top: 9px;
  }
  .return {
    bottom: 1.8%;
    padding: 9px 14px;
    font-size: 14px;
  }
  .distribution {
    inset: 29% var(--gutter) 24%;
    flex-direction: column;
    gap: 8px;
  }
  .orbit {
    height: 31%;
    max-width: none;
    flex: none;
  }
  .orbit small {
    font-size: 8px;
  }
  .orbit strong {
    font-size: 21px;
    margin: 0;
  }
  .catalogue {
    width: 100%;
    min-height: 0;
    padding: 7px;
  }
  .list-head {
    padding: 4px 6px 8px;
  }
  .list button {
    font-size: 11px;
    min-height: 44px;
    gap: 4px;
    grid-template-columns: 12px 1fr 18% 15%;
    padding: 8px 3px;
  }
}
@media (max-height: 690px) {
  .headline {
    top: 88px;
  }
  h1 {
    font-size: 32px;
    margin: 3px 0;
  }
  .series {
    top: 31%;
  }
  .eyebrow {
    font-size: 9px;
  }
  .catalogue {
    padding-block: 5px;
  }
  .distribution {
    top: 37%;
    bottom: 27%;
  }
  .readout {
    padding-top: 6px;
  }
  .orbit {
    display: none;
  }
  .catalogue {
    width: 100%;
  }
}
</style>
