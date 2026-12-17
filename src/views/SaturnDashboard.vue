<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useTokenTelemetry } from '@/composables/useTokenTelemetry';
import { useOrbitalView } from '@/composables/useOrbitalView';
import { useFlight } from '@/composables/useFlight';
import { useAnimatedNumber } from '@/composables/useAnimatedNumber';
import { useOpticalSheen } from '@/composables/useOpticalSheen';
import { combine, windowDays } from '@/data/telemetry';
import { compact, exact, modelColor, parts, share, zero } from '@/data/tokenDisplay';
import type { PlotFrame } from '@/data/telemetryPlot';
import TokenCurve from '@/components/TokenCurve.vue';

interface StatItem {
  label: string;
  kind: 'tokens' | 'share';
  num: number | null;
  exactText: string;
  color: string;
}

const emit = defineEmits<{ plot: [frame: PlotFrame | null] }>();
const { data, failed, refresh } = useTokenTelemetry();
const { closeDetail } = useOrbitalView();
const { isStarMapOpen } = useFlight();
const sheen = useOpticalSheen();
const route = useRoute();
const router = useRouter();
const range = computed(() => ([7, 90].includes(Number(route.query.days)) ? Number(route.query.days) : 30));
const models = computed(() => route.query.view === 'models');
const choosing = ref(false);
const hoveredModel = ref<string | null>(null);
const hoveredPart = ref<string | null>(null);

const viewTabsRef = ref<HTMLElement | null>(null);
const overviewTabRef = ref<HTMLButtonElement | null>(null);
const modelsTabRef = ref<HTMLButtonElement | null>(null);
const tabLine = ref({ x: 0, w: 0, ready: false });
const tabAnimate = ref(false);
let tabObserver: ResizeObserver | null = null;
let tabRaf = 0;

function measureViewTabs() {
  const activeBtn = models.value ? modelsTabRef.value : overviewTabRef.value;
  if (!activeBtn || !activeBtn.offsetWidth) return;
  tabLine.value = { x: activeBtn.offsetLeft, w: activeBtn.offsetWidth, ready: true };
}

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
const breakdownTotal = computed(() => breakdown.value.reduce((sum, item) => sum + (item.value ?? 0), 0));

const stats = computed<StatItem[]>(() => {
  const d = data.value;
  if (!d) return [];
  if (comparing.value) {
    const diff = Math.abs(selected.value[0].usage.total - selected.value[1].usage.total);
    return [
      ...selected.value.map((m) => ({
        label: m.name,
        kind: 'tokens' as const,
        num: m.usage.total,
        exactText: exact(m.usage.total),
        color: m.color,
      })),
      {
        label: 'Difference',
        kind: 'tokens' as const,
        num: diff,
        exactText: exact(diff),
        color: '',
      },
    ];
  }
  const one = selected.value[0];
  if (one) {
    const todayVal = d.days.find((v) => v.date === d.asOf)?.models[one.name]?.total ?? 0;
    const pct = total.value.total ? (one.usage.total / total.value.total) * 100 : null;
    return [
      { label: 'Today', kind: 'tokens', num: todayVal, exactText: exact(todayVal), color: '' },
      {
        label: range.value + 'D Tokens',
        kind: 'tokens',
        num: one.usage.total,
        exactText: exact(one.usage.total),
        color: one.color,
      },
      {
        label: 'Model share',
        kind: 'share',
        num: pct,
        exactText: share(one.usage.total, total.value.total),
        color: '',
      },
    ];
  }
  return [
    { label: 'Today', kind: 'tokens', num: d.today.total, exactText: exact(d.today.total), color: '' },
    { label: 'This month', kind: 'tokens', num: d.month.total, exactText: exact(d.month.total), color: '' },
    { label: 'All time · recorded', kind: 'tokens', num: d.allTime.total, exactText: exact(d.allTime.total), color: '' },
  ];
});

const animStat0 = useAnimatedNumber(() => (data.value ? (stats.value[0]?.num ?? null) : null), 360);
const animStat1 = useAnimatedNumber(() => (data.value ? (stats.value[1]?.num ?? null) : null), 360);
const animStat2Tokens = useAnimatedNumber(
  () => (data.value && stats.value[2]?.kind === 'tokens' ? stats.value[2].num : null),
  360,
);
const animStat2Share = useAnimatedNumber(
  () => (data.value && stats.value[2]?.kind === 'share' ? stats.value[2].num : null),
  320,
);

function displayStat(index: number, item: StatItem): string {
  if (item.kind === 'share') {
    const v = animStat2Share.value;
    return v === null ? '—' : `${v.toFixed(1)}%`;
  }
  const v = index === 0 ? animStat0.value : index === 1 ? animStat1.value : animStat2Tokens.value;
  return compact(v === null ? null : Math.round(v));
}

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

const topArcNames = computed(() => new Set(arcs.value.filter((a) => a.name !== 'Others').map((a) => a.name)));
const hoveredChoice = computed(() =>
  hoveredModel.value ? choices.value.find((m) => m.name === hoveredModel.value) ?? null : null,
);
const hoveredArcKey = computed(() => {
  if (!hoveredModel.value) return null;
  if (hoveredModel.value === 'Others') return 'Others';
  return topArcNames.value.has(hoveredModel.value) ? hoveredModel.value : 'Others';
});

const orbitReadout = computed(() => {
  const othersArc = arcs.value.find((a) => a.name === 'Others');
  if (hoveredModel.value === 'Others' && othersArc) {
    return {
      eyebrow: 'Others',
      color: '#b8b8c4',
      amount: othersArc.amount,
      sub: `${share(othersArc.amount, total.value.total)} · ${range.value}D`,
      linked: true,
    };
  }
  if (hoveredChoice.value) {
    return {
      eyebrow: hoveredChoice.value.name,
      color: hoveredChoice.value.color,
      amount: hoveredChoice.value.usage.total,
      sub: `${share(hoveredChoice.value.usage.total, total.value.total)} · ${range.value}D`,
      linked: true,
    };
  }
  return {
    eyebrow: `${range.value}D Tokens`,
    color: '',
    amount: total.value.total,
    sub: othersArc ? `Others ${share(othersArc.amount, total.value.total)}` : '',
    linked: false,
  };
});

const animatedOrbitTotal = useAnimatedNumber(() => orbitReadout.value.amount, 260);

function isRowLinked(name: string): boolean {
  if (!hoveredModel.value) return false;
  if (hoveredModel.value === 'Others') return !topArcNames.value.has(name);
  return hoveredModel.value === name;
}

function select(view: boolean, model?: string, compare?: string, days = range.value) {
  choosing.value = false;
  hoveredModel.value = null;
  void router.replace({ query: { days: String(days), view: view ? 'models' : undefined, model, compare } });
}
function changeRange(days: number) {
  select(models.value, selected.value[0]?.name, selected.value[1]?.name, days);
}
function choose(name: string) {
  if (choosing.value) select(true, selected.value[0]?.name, name);
  else select(true, name);
}
function onArcActivate(name: string) {
  if (name === 'Others') return;
  if (choosing.value && selected.value[0]?.name === name) return;
  choose(name);
}

const RANGE_SHORTCUTS: Record<string, number> = { '1': 7, '2': 30, '3': 90 };

function handleKeydown(e: KeyboardEvent) {
  if (isStarMapOpen.value) return;
  if (e.key === 'Escape' && choosing.value) {
    e.preventDefault();
    choosing.value = false;
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  if (target && (target.matches('input, textarea, select') || target.isContentEditable)) return;
  const nextDays = RANGE_SHORTCUTS[e.key];
  if (nextDays !== undefined) {
    e.preventDefault();
    if (nextDays !== range.value) changeRange(nextDays);
  }
}

watch([listOpen, range], () => {
  hoveredModel.value = null;
});
watch(comparing, () => {
  hoveredPart.value = null;
});
watch(models, () => {
  void nextTick(measureViewTabs);
});

onMounted(() => {
  measureViewTabs();
  if (viewTabsRef.value) {
    tabObserver = new ResizeObserver(measureViewTabs);
    tabObserver.observe(viewTabsRef.value);
  }
  void document.fonts?.ready.then(measureViewTabs);
  tabRaf = window.requestAnimationFrame(() => {
    measureViewTabs();
    tabAnimate.value = true;
  });
  window.addEventListener('keydown', handleKeydown, true);
});
onBeforeUnmount(() => {
  tabObserver?.disconnect();
  if (tabRaf) window.cancelAnimationFrame(tabRaf);
  window.removeEventListener('keydown', handleKeydown, true);
});
</script>

<template>
  <main class="telemetry-screen">
    <section class="headline">
      <div class="eyebrow">Saturn　/　B Ring <span>·</span> {{ data ? data.source + ' data' : 'Linking' }}</div>
      <h1>Token Telemetry</h1>
      <div class="filters">
        <div
          ref="viewTabsRef"
          class="tabs view-tabs"
          :class="{ 'is-ready': tabLine.ready, 'is-animated': tabAnimate }"
          :style="tabLine.ready ? { '--tab-x': tabLine.x + 'px', '--tab-w': tabLine.w + 'px' } : undefined"
        >
          <button ref="overviewTabRef" :aria-pressed="!models" @click="select(false)">Overview</button>
          <button ref="modelsTabRef" :aria-pressed="models" @click="select(true)">Models</button>
        </div>
        <span class="filters-sep" aria-hidden="true" />
        <div class="tabs range" :style="{ '--step': [7, 30, 90].indexOf(range) }">
          <button
            v-for="(n, idx) in [7, 30, 90]"
            :key="n"
            :aria-pressed="range === n"
            :title="`${n}D (Press ${idx + 1})`"
            @click="changeRange(n)"
          >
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
        <div class="orbit" :class="{ 'is-linked': orbitReadout.linked }">
          <svg viewBox="-60 -60 120 120" aria-label="Model share">
            <circle r="57" stroke="#ffda9944" stroke-width=".6" stroke-dasharray=".4 2" pointer-events="none" />
            <circle r="47" stroke="#ffda9955" stroke-width=".35" pointer-events="none" />
            <g
              v-for="arc in arcs"
              :key="arc.name"
              class="arc-group"
              :class="{
                'is-active': hoveredArcKey === arc.name,
                'is-dimmed': hoveredArcKey !== null && hoveredArcKey !== arc.name,
                'is-clickable': arc.name !== 'Others' && !(choosing && selected[0]?.name === arc.name),
              }"
              :style="{ color: arc.color }"
              :role="arc.name !== 'Others' ? 'button' : undefined"
              :tabindex="arc.name !== 'Others' ? 0 : undefined"
              :aria-disabled="arc.name !== 'Others' && choosing && selected[0]?.name === arc.name ? 'true' : undefined"
              :aria-label="`${arc.name} · ${compact(arc.amount)} (${share(arc.amount, total.total)})`"
              @pointerenter="hoveredModel = arc.name"
              @pointerleave="hoveredModel === arc.name && (hoveredModel = null)"
              @focus="hoveredModel = arc.name"
              @blur="hoveredModel === arc.name && (hoveredModel = null)"
              @click="onArcActivate(arc.name)"
              @keydown.enter.prevent="onArcActivate(arc.name)"
              @keydown.space.prevent="onArcActivate(arc.name)"
            >
              <circle
                class="arc-hit"
                r="52"
                pathLength="100"
                stroke-width="11"
                stroke="transparent"
                :stroke-dasharray="Math.max(0.8, arc.length) + ' 100'"
                :stroke-dashoffset="-arc.offset"
              />
              <circle
                class="arc-stroke"
                r="52"
                pathLength="100"
                :stroke="arc.color"
                :stroke-dasharray="Math.max(0, arc.length - 0.6) + ' 100'"
                :stroke-dashoffset="-arc.offset"
              >
                <title>{{ arc.name }} · {{ share(arc.amount, total.total) }}</title>
              </circle>
            </g>
          </svg>
          <small class="orbit-eyebrow" :style="orbitReadout.color ? { color: orbitReadout.color } : undefined">
            {{ orbitReadout.eyebrow }}
          </small>
          <strong>{{ compact(animatedOrbitTotal === null ? null : Math.round(animatedOrbitTotal)) }}</strong>
          <small v-if="orbitReadout.sub" class="orbit-sub">{{ orbitReadout.sub }}</small>
        </div>
        <div class="catalogue" @pointermove="sheen.onPointerMove" @pointerleave="sheen.onPointerLeave">
          <div class="list-head">
            <small>{{ choosing ? 'Compare with' : 'Model distribution' }} · {{ choices.length }}</small>
            <button v-if="choosing" @click="choosing = false">Cancel ×</button>
          </div>
          <div class="list">
            <button
              v-for="m in choices"
              :key="m.name"
              :class="{ 'is-linked': isRowLinked(m.name) }"
              :style="{ '--row-accent': m.color }"
              :disabled="choosing && selected[0]?.name === m.name"
              :title="m.name + ' · ' + exact(m.usage.total)"
              @pointerenter="hoveredModel = m.name"
              @pointerleave="hoveredModel === m.name && (hoveredModel = null)"
              @focus="hoveredModel = m.name"
              @blur="hoveredModel === m.name && (hoveredModel = null)"
              @click="choose(m.name)"
            >
              <i :style="{ color: m.color }">◆</i>
              <span>{{ m.name }}</span>
              <span>{{ compact(m.usage.total) }}</span>
              <span :style="{ color: m.color }">{{ share(m.usage.total, total.total) }}</span>
              <em class="row-action" aria-hidden="true">{{ choosing ? '+' : '↗' }}</em>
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
            class="series-chip is-model"
            :style="{ color: s.color, '--chip-accent': s.color }"
            :title="s.name"
            @click="select(true)"
          >
            <i aria-hidden="true">{{ i ? '●' : '◆' }}</i> {{ s.name }}
          </button>
          <button v-if="comparing" class="series-chip is-action" @click="select(true, selected[0].name)">
            Remove <span aria-hidden="true">×</span>
          </button>
          <button
            v-else
            class="series-chip is-action is-primary"
            :disabled="choices.length < 2"
            @click="choosing = true"
          >
            <span aria-hidden="true">+</span> Compare
          </button>
          <button class="series-chip is-action" @click="select(true)">
            All models <span class="chip-arrow" aria-hidden="true">↗</span>
          </button>
        </div>
        <TokenCurve :series="series" :dates="dates" @plot="emit('plot', $event)" />
      </template>
      <section class="readout">
        <div class="metrics">
          <div
            v-for="(m, idx) in stats"
            :key="idx"
            tabindex="0"
            :aria-label="m.label + ' ' + m.exactText"
            :data-full="m.label + ' · ' + m.exactText"
          >
            <small :style="{ color: m.color }">{{ m.label }}</small>
            <strong>{{ displayStat(idx, m) }}</strong>
          </div>
        </div>
        <div v-if="!comparing" class="mix">
          <small>{{ range }}D</small>
          <div class="bar">
            <i
              v-for="b in breakdown"
              :key="b.label"
              :class="{
                'is-active': hoveredPart === b.label,
                'is-dimmed': hoveredPart !== null && hoveredPart !== b.label,
              }"
              :style="{ flexGrow: b.value ?? 0, background: b.color, '--part-color': b.color }"
              @pointerenter="hoveredPart = b.label"
              @pointerleave="hoveredPart === b.label && (hoveredPart = null)"
            />
          </div>
          <span
            v-for="b in breakdown"
            :key="b.label"
            class="mix-item"
            tabindex="0"
            :class="{
              'is-active': hoveredPart === b.label,
              'is-dimmed': hoveredPart !== null && hoveredPart !== b.label,
            }"
            :title="exact(b.value)"
            @pointerenter="hoveredPart = b.label"
            @pointerleave="hoveredPart === b.label && (hoveredPart = null)"
            @focus="hoveredPart = b.label"
            @blur="hoveredPart === b.label && (hoveredPart = null)"
          >
            <b :style="{ color: b.color }">●</b> {{ b.label }} {{ compact(b.value) }}
            <em v-if="hoveredPart === b.label && b.value !== null && breakdownTotal > 0" class="mix-share">
              · {{ share(b.value, breakdownTotal) }}
            </em>
          </span>
        </div>
        <div v-else class="mix">Comparison · {{ range }} days · Shared scale</div>
        <div class="stamp">
          <span>{{ records.length }}/{{ range }} days recorded</span><span>{{ asOf }} · {{ data.timeZone }}</span>
        </div>
      </section>
    </template>
    <button
      class="return"
      @pointermove="sheen.onPointerMove"
      @pointerleave="sheen.onPointerLeave"
      @click="closeDetail"
    >
      <span class="plaque-surface" aria-hidden="true" />
      <span class="plaque-sweep" aria-hidden="true" />
      <span class="return-arrow" aria-hidden="true">←</span>
      <span class="return-label">Return to Orbit</span>
      <span class="plaque-sep" aria-hidden="true" />
      <kbd>Esc</kbd>
    </button>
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
.filters {
  display: inline-flex;
  align-items: center;
  padding: 3px 5px;
  border-radius: 3px;
  border: 1px solid rgba(244, 210, 148, 0.22);
  background:
    linear-gradient(180deg, rgba(255, 238, 200, 0.065), transparent 55%),
    linear-gradient(155deg, rgba(16, 15, 16, 0.72), rgba(6, 9, 15, 0.78));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow:
    inset 0 1px 0 rgba(255, 242, 210, 0.14),
    0 8px 24px rgba(0, 0, 0, 0.38);
}
.filters-sep {
  width: 1px;
  height: 16px;
  margin: 0 7px;
  background: linear-gradient(180deg, transparent, rgba(248, 211, 148, 0.42), transparent);
  flex-shrink: 0;
}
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
  gap: 2px;
}
button {
  color: #d9d6d2;
  padding: 0;
  transition:
    color 0.22s ease,
    border-color 0.22s ease,
    background-color 0.22s ease,
    box-shadow 0.22s ease,
    filter 0.24s ease,
    transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
}
button:focus-visible {
  outline: 1.5px solid #f8d394;
  outline-offset: 3px;
  border-radius: 3px;
}
.tabs button {
  position: relative;
  z-index: 1;
  padding: 6px 14px;
  font: clamp(14.5px, 1.12vw, 17.5px)/1.2 var(--font-ui);
  letter-spacing: 0.025em;
  color: #cbc7bf;
  border-radius: 2px;
}
.tabs button:hover {
  color: #fff3dd;
}
.tabs button:active {
  transform: scale(0.97);
}
.tabs button::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 10px;
  right: 10px;
  height: 1.5px;
  background: var(--gold);
  box-shadow: 0 0 8px #facb68;
  transform: scaleX(0);
  transition: transform 0.25s;
}
.tabs button[aria-pressed='true'] {
  color: #ffe6b8;
  text-shadow: 0 0 14px rgba(248, 211, 148, 0.34);
}
.tabs button[aria-pressed='true']::after {
  transform: scaleX(1);
}
.view-tabs {
  position: relative;
}
.view-tabs.is-ready button::after {
  display: none;
}
.view-tabs.is-ready::before {
  content: '';
  position: absolute;
  left: 0;
  top: 1px;
  bottom: 1px;
  width: var(--tab-w, 0px);
  border-radius: 2px;
  background: linear-gradient(180deg, rgba(248, 211, 148, 0.13), rgba(248, 211, 148, 0.04));
  box-shadow: inset 0 1px 0 rgba(255, 240, 206, 0.14);
  transform: translate3d(var(--tab-x, 0px), 0, 0);
  pointer-events: none;
}
.view-tabs.is-ready::after {
  content: '';
  position: absolute;
  left: 0;
  bottom: -1px;
  height: 1.5px;
  width: var(--tab-w, 0px);
  background: linear-gradient(90deg, transparent 4%, #ffe5ad 28%, #fff3d4 50%, #ffe5ad 72%, transparent 96%);
  box-shadow:
    0 0 10px #facb68,
    0 -3px 12px rgba(248, 211, 148, 0.38);
  transform: translate3d(var(--tab-x, 0px), 0, 0);
  pointer-events: none;
}
.view-tabs.is-ready.is-animated::before,
.view-tabs.is-ready.is-animated::after {
  transition:
    transform 300ms cubic-bezier(0.22, 1, 0.36, 1),
    width 280ms cubic-bezier(0.22, 1, 0.36, 1);
  transition:
    transform 340ms linear(0, 0.45 15%, 1.04 40%, 0.99 68%, 1),
    width 280ms cubic-bezier(0.22, 1, 0.36, 1);
}
.range {
  position: relative;
  --rbtn: 46px;
  --rgap: 2px;
  gap: var(--rgap);
}
.range button {
  width: var(--rbtn);
  padding: 6px 0;
  font: 12.5px/1.25 var(--mono);
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
}
.range button::after {
  display: none;
}
.range::before {
  content: '';
  position: absolute;
  left: 0;
  top: 1px;
  bottom: 1px;
  width: var(--rbtn);
  border-radius: 2px;
  background: linear-gradient(180deg, rgba(248, 211, 148, 0.13), rgba(248, 211, 148, 0.04));
  box-shadow: inset 0 1px 0 rgba(255, 240, 206, 0.14);
  transform: translate3d(calc(var(--step) * (var(--rbtn) + var(--rgap))), 0, 0);
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
  transition: transform 350ms linear(0, 0.45 15%, 1.04 40%, 0.99 68%, 1);
  pointer-events: none;
}
.range::after {
  content: '';
  position: absolute;
  left: 0;
  bottom: -1px;
  height: 1.5px;
  width: var(--rbtn);
  background: linear-gradient(90deg, transparent 6%, #ffe5ad 28%, #fff3d4 50%, #ffe5ad 72%, transparent 94%);
  box-shadow:
    0 0 10px #facb68,
    0 -3px 12px rgba(248, 211, 148, 0.38);
  transform: translate3d(calc(var(--step) * (var(--rbtn) + var(--rgap))), 0, 0);
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
  transition: transform 350ms linear(0, 0.45 15%, 1.04 40%, 0.99 68%, 1);
  pointer-events: none;
}
.warning {
  margin-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font: 12px var(--mono);
  color: #ffd197;
}
.warning button {
  padding: 3px 9px;
  border-radius: 2px;
  border: 1px solid rgba(248, 211, 148, 0.36);
  background: rgba(12, 14, 20, 0.78);
  color: #ffe8bd;
  font: 11px var(--mono);
  letter-spacing: 0.06em;
}
.warning button:hover {
  border-color: var(--gold);
  background: rgba(248, 211, 148, 0.12);
}
.series {
  position: absolute;
  top: 19.6%;
  right: var(--gutter);
  gap: 8px;
  flex-wrap: wrap;
  max-width: 46%;
  justify-content: flex-end;
  z-index: 2;
}
.series-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: 12px/1.2 var(--mono);
  letter-spacing: 0.03em;
  overflow-wrap: anywhere;
  padding: 6px 11px;
  border-radius: 2px;
  border: 1px solid rgba(244, 210, 148, 0.24);
  background:
    linear-gradient(180deg, rgba(255, 240, 206, 0.07), transparent 52%),
    linear-gradient(155deg, rgba(16, 15, 18, 0.8), rgba(6, 9, 15, 0.86));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow:
    inset 0 1px 0 rgba(255, 244, 216, 0.12),
    0 6px 18px rgba(0, 0, 0, 0.42);
}
.series-chip i {
  font-style: normal;
  font-size: 9px;
  text-shadow: 0 0 8px currentColor;
}
.series-chip.is-model {
  border-color: color-mix(in srgb, var(--chip-accent, #f8d394) 36%, rgba(255, 240, 210, 0.12));
  box-shadow:
    inset 2px 0 0 var(--chip-accent, var(--gold)),
    inset 0 1px 0 rgba(255, 244, 216, 0.12),
    0 6px 18px rgba(0, 0, 0, 0.44);
}
.series-chip.is-action {
  color: #ecd7ad;
}
.series-chip.is-primary {
  border-color: rgba(248, 211, 148, 0.42);
  color: #ffe8bc;
  background:
    linear-gradient(180deg, rgba(248, 211, 148, 0.14), rgba(248, 211, 148, 0.03) 56%),
    linear-gradient(155deg, rgba(22, 18, 15, 0.84), rgba(8, 10, 16, 0.9));
}
.series-chip:hover:not(:disabled),
.series-chip:focus-visible:not(:disabled) {
  border-color: color-mix(in srgb, var(--chip-accent, #f8d394) 72%, rgba(255, 244, 218, 0.45));
  color: #fff8ea;
  box-shadow:
    inset 0 1px 0 rgba(255, 246, 224, 0.22),
    0 8px 22px rgba(0, 0, 0, 0.5),
    0 0 16px color-mix(in srgb, var(--chip-accent, #f8d394) 22%, transparent);
}
.series-chip.is-model:hover:not(:disabled),
.series-chip.is-model:focus-visible:not(:disabled) {
  color: var(--chip-accent);
  box-shadow:
    inset 2px 0 0 var(--chip-accent, var(--gold)),
    inset 0 1px 0 rgba(255, 246, 224, 0.22),
    0 8px 22px rgba(0, 0, 0, 0.5),
    0 0 16px color-mix(in srgb, var(--chip-accent, #f8d394) 26%, transparent);
}
.series-chip .chip-arrow {
  display: inline-block;
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
.series-chip:is(:hover, :focus-visible):not(:disabled) .chip-arrow {
  transform: translate3d(2px, -2px, 0);
}
.series-chip:active:not(:disabled) {
  transform: scale(0.97);
}
.series-chip:disabled {
  opacity: 0.38;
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
  border-radius: 4px;
}
.metrics > div:focus-visible {
  outline: 1.5px solid #f8d394aa;
  outline-offset: 4px;
}
.metrics > div::after {
  content: attr(data-full);
  position: absolute;
  bottom: calc(100% + 6px);
  left: 0;
  background: #080c13f2;
  backdrop-filter: blur(10px);
  border: 1px solid #fbe4a659;
  border-radius: 4px;
  padding: 6px 9px;
  font: 12px var(--mono);
  font-variant-numeric: tabular-nums;
  width: max-content;
  max-width: 220px;
  overflow-wrap: anywhere;
  z-index: 2;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: translate3d(0, 4px, 0);
  transition:
    opacity 180ms ease,
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
    visibility 0s linear 180ms;
}
.metrics > div:is(:hover, :focus-visible)::after {
  opacity: 1;
  visibility: visible;
  transform: translate3d(0, 0, 0);
  transition:
    opacity 180ms ease,
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
    visibility 0s;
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
  font-variant-numeric: lining-nums tabular-nums;
}
.mix {
  gap: 16px;
  font: 13px var(--font-ui);
  color: #dfdcd2;
  margin-top: 1.3vh;
  letter-spacing: 0.02em;
}
.mix b {
  font-size: 9px;
}
.mix-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: default;
  border-radius: 3px;
  padding: 1px 4px;
  margin: -1px -4px;
  font-variant-numeric: tabular-nums;
  transition:
    opacity 200ms ease,
    color 200ms ease,
    background-color 200ms ease;
}
.mix-item:focus-visible {
  outline: 1.5px solid #f8d394aa;
  outline-offset: 2px;
}
.mix-item.is-active {
  color: #fff6e4;
  background: rgba(248, 211, 148, 0.08);
}
.mix-item.is-dimmed {
  opacity: 0.36;
}
.mix-share {
  font: 11px var(--mono);
  font-style: normal;
  color: var(--gold);
  letter-spacing: 0.04em;
}
.bar {
  display: flex;
  gap: 2px;
  width: clamp(70px, 11vw, 196px);
  height: 3px;
}
.bar i {
  display: block;
  flex-basis: 0;
  flex-shrink: 1;
  min-width: 0;
  border-radius: 1px;
  transform-origin: center;
  transition:
    flex-grow 420ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 200ms ease,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 200ms ease;
}
.bar i.is-active {
  transform: scaleY(1.85);
  box-shadow: 0 0 9px var(--part-color, #ffd492);
}
.bar i.is-dimmed {
  opacity: 0.26;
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
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  gap: 11px;
  padding: 11px 16px 11px 15px;
  color: #fff1d4;
  font: 400 15.5px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  text-shadow: 0 1px 6px rgba(3, 6, 12, 0.85);
  filter: drop-shadow(0 10px 26px rgba(0, 0, 0, 0.56));
}
.plaque-surface {
  position: absolute;
  inset: 0;
  z-index: -2;
  pointer-events: none;
  clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
  background: linear-gradient(
    135deg,
    rgba(255, 236, 190, 0.78) 0%,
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
.plaque-sep {
  width: 1px;
  height: 14px;
  background: linear-gradient(180deg, transparent, rgba(248, 211, 148, 0.45), transparent);
}
.return-arrow {
  display: inline-block;
  color: #f8d394;
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), color 220ms ease;
}
.return:hover,
.return:focus-visible {
  color: #fff9eb;
  filter:
    drop-shadow(0 12px 30px rgba(0, 0, 0, 0.62))
    drop-shadow(0 0 22px rgba(248, 211, 148, 0.28));
}
.return:is(:hover, :focus-visible) .plaque-surface {
  background: linear-gradient(
    135deg,
    rgba(255, 244, 214, 0.98) 0%,
    rgba(248, 211, 148, 0.54) 40%,
    rgba(216, 174, 108, 0.36) 70%,
    rgba(255, 236, 190, 0.88) 100%
  );
}
.return:is(:hover, :focus-visible) .plaque-surface::after {
  opacity: 1;
}
.return:is(:hover, :focus-visible) .plaque-sweep::before {
  transform: translate3d(340%, 0, 0) skewX(-18deg);
}
.return:is(:hover, :focus-visible) .return-arrow {
  color: #fff4d8;
  transform: translate3d(-3px, 0, 0);
}
.return:is(:hover, :focus-visible) kbd {
  border-color: rgba(255, 234, 184, 0.64);
  color: #fff4d8;
  background: linear-gradient(180deg, rgba(255, 236, 190, 0.16), rgba(10, 12, 18, 0.62));
}
.return:focus-visible {
  outline: none;
  filter:
    drop-shadow(0 0 1.5px #ffe8b8)
    drop-shadow(0 0 16px rgba(248, 211, 148, 0.48));
}
.return:active {
  transform: scale(0.975);
}
kbd {
  font: 10px/1 var(--mono);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #f6d59b;
  border: 1px solid rgba(248, 211, 148, 0.34);
  border-radius: 2px;
  padding: 4px 6px;
  background: linear-gradient(180deg, rgba(255, 235, 190, 0.09), rgba(6, 9, 14, 0.56));
  box-shadow: inset 0 1px 0 rgba(255, 242, 210, 0.16);
  transition: border-color 220ms ease, color 220ms ease, background 220ms ease;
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
  grid-template-columns: minmax(0, 1fr);
  align-content: center;
  justify-items: center;
  text-align: center;
}
.orbit > small,
.orbit > strong {
  position: relative;
  z-index: 1;
  pointer-events: none;
}
.orbit-eyebrow,
.orbit-sub {
  max-width: 72%;
  margin-inline: auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 200ms ease;
}
.orbit-sub {
  color: #d6c5a3;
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
.arc-hit {
  pointer-events: stroke;
}
.arc-stroke {
  stroke-width: 2.7;
  pointer-events: none;
  transition:
    stroke-width 220ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 220ms ease,
    filter 220ms ease;
}
.arc-group.is-clickable .arc-hit {
  cursor: pointer;
}
.arc-group:focus-visible {
  outline: none;
}
.arc-group.is-active .arc-stroke,
.arc-group:focus-visible .arc-stroke {
  stroke-width: 4.9;
  filter: drop-shadow(0 0 6px currentColor);
}
.arc-group.is-dimmed .arc-stroke {
  opacity: 0.24;
}
.orbit strong {
  margin: 5px 0;
}
.catalogue {
  position: relative;
  overflow: hidden;
  max-height: 100%;
  width: min(52%, 690px);
  display: flex;
  flex-direction: column;
  background: linear-gradient(108deg, #080e16e6, #080c12b3);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  padding: 12px 22px;
  border-block: 1px solid #deb47766;
  box-shadow: inset 0 1px 0 rgba(255, 236, 198, 0.1);
}
.catalogue::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(
    260px circle at var(--mx, 50%) var(--my, 50%),
    rgba(255, 224, 162, 0.095),
    transparent 72%
  );
  opacity: var(--sheen, 0);
  transition: opacity 240ms ease;
  pointer-events: none;
}
.list-head,
.list {
  position: relative;
  z-index: 1;
}
.list-head {
  justify-content: space-between;
  padding: 5px 0 12px;
}
.list-head button {
  font: 11px/1.2 var(--mono);
  letter-spacing: 0.06em;
  color: #f6daa6;
  padding: 4px 10px;
  border-radius: 2px;
  border: 1px solid rgba(248, 211, 148, 0.3);
  background: rgba(12, 14, 20, 0.72);
  box-shadow: inset 0 1px 0 rgba(255, 242, 212, 0.12);
}
.list-head button:hover,
.list-head button:focus-visible {
  border-color: var(--gold);
  color: #fff6e2;
  background: rgba(248, 211, 148, 0.12);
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
  grid-template-columns: 16px 1fr 19% 16% 14px;
  width: 100%;
  gap: 8px;
  border-top: 1px solid #dec28d22;
  border-radius: 0;
  text-align: right;
  padding: 11px 9px;
  font: 14px var(--mono);
  font-variant-numeric: tabular-nums;
}
.list button span:first-of-type {
  text-align: left;
  overflow-wrap: anywhere;
}
.list button:hover:not(:disabled),
.list button:focus-visible:not(:disabled),
.list button.is-linked:not(:disabled) {
  background: color-mix(in srgb, var(--row-accent, #ffe5b3) 11%, rgba(255, 229, 179, 0.04));
  box-shadow: inset 2px 0 0 var(--row-accent, var(--gold));
  outline-offset: -2px;
}
.list button:active:not(:disabled) {
  transform: scale(0.992);
}
.list button:disabled {
  opacity: 0.4;
}
.list i {
  font-size: 10px;
  font-style: normal;
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
.list button.is-linked:not(:disabled) i {
  transform: scale(1.25);
}
.row-action {
  font-style: normal;
  font-size: 11px;
  color: var(--row-accent, var(--gold));
  opacity: 0;
  transform: translate3d(-3px, 0, 0);
  transition:
    opacity 180ms ease,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}
.list button:is(:hover, :focus-visible, .is-linked):not(:disabled) .row-action {
  opacity: 0.92;
  transform: translate3d(0, 0, 0);
}
@media (hover: none) {
  .row-action {
    opacity: 0.55;
    transform: none;
  }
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
  .range::before,
  .range::after,
  .view-tabs::before,
  .view-tabs::after,
  .tabs button::after,
  .bar i,
  .arc-stroke,
  .mix-item,
  .metrics > div::after,
  .plaque-surface,
  .plaque-surface::after,
  .plaque-sweep::before,
  .return-arrow,
  .series-chip .chip-arrow,
  .catalogue::before,
  .row-action,
  .list i,
  kbd,
  button {
    transition: none;
  }
  .plaque-sweep::before {
    display: none;
  }
  button:active,
  .return:active,
  .return:is(:hover, :focus-visible) .return-arrow,
  .series-chip:is(:hover, :focus-visible):not(:disabled) .chip-arrow,
  .list button:active:not(:disabled) {
    transform: none;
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
  .filters {
    padding: 2px 4px;
  }
  .filters-sep {
    margin: 0 5px;
    height: 14px;
  }
  .tabs button {
    font-size: 13.5px;
    padding: 5px 10px;
  }
  .range {
    --rbtn: 38px;
    --rgap: 2px;
  }
  .range button {
    font-size: 11.5px;
    padding: 5px 0;
  }
  .series {
    inset: 30.5% var(--gutter) auto;
    max-width: none;
    justify-content: flex-start;
    gap: 6px 8px;
  }
  .series-chip {
    font-size: 11px;
    padding: 4px 8px;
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
    transform: translate3d(-50%, 4px, 0);
  }
  .metrics > div:nth-child(2):is(:hover, :focus-visible)::after {
    transform: translate3d(-50%, 0, 0);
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
  .mix small,
  .mix-share {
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
    padding: 9px 13px;
    gap: 9px;
    font-size: 13.5px;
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
    font-size: 7.5px;
    letter-spacing: 0.04em;
  }
  .orbit-eyebrow,
  .orbit-sub {
    max-width: 78%;
  }
  .orbit strong {
    font-size: 19px;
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
    padding: 8px 8px 8px 4px;
  }
  .row-action {
    display: none;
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
