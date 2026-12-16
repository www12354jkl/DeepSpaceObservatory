<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { plotLine, type PlotFrame } from '@/data/telemetryPlot';
import { dateLabel, exact, parts } from '@/data/tokenDisplay';
import type { TokenUsage } from '@/data/telemetry';
import { useFlight } from '@/composables/useFlight';

const props = defineProps<{
  dates: string[];
  series: { name: string; color: string; rows: (TokenUsage | null)[] }[];
}>();
const emit = defineEmits<{ plot: [frame: PlotFrame | null] }>();
const { sceneReady, sceneError, isStarMapOpen } = useFlight();
const area = ref<HTMLElement>();
const box = ref({ x: 0, y: 0, width: 0, height: 0 });
const active = ref(-1);
const pinned = ref(false);
const key = computed(() => [props.dates.length, ...props.series.map((s) => s.name)].join('/'));
const lines = computed(() => {
  const ceiling = Math.max(1, ...props.series.flatMap((s) => s.rows.map((r) => r?.total ?? 0))) * 1.12;
  return props.series.map((s) =>
    plotLine(
      s.rows.map((v) => v?.total ?? null),
      ceiling,
      s.color,
    ),
  );
});
const ticks = computed(() => {
  const count = box.value.width < 550 ? 3 : props.dates.length === 7 ? 7 : 5;
  return Array.from({ length: count }, (_, i) => Math.round((i * (props.dates.length - 1)) / (count - 1)));
});
const ratio = (i: number) => i / (props.dates.length - 1);
const focusX = computed(() => ratio(active.value) * box.value.width);
const focusY = computed(
  () => Math.min(...lines.value.map((line) => line.points[active.value]?.y ?? 1)) * box.value.height,
);
const flip = computed(() => focusX.value > box.value.width * 0.54);
const tooltipStyle = computed(() => {
  if (box.value.width < 520) return { width: '100%', left: '0px', top: box.value.height + 32 + 'px' };
  const width = 238;
  const left = focusX.value + (flip.value ? -width - 35 : 35);
  return {
    width: width + 'px',
    left: Math.max(0, Math.min(box.value.width - width, left)) + 'px',
    top: Math.max(-80, focusY.value - 150) + 'px',
  };
});
const values = computed(() => props.series.map((s) => ({ ...s, usage: s.rows[active.value] })));
const description = computed(() =>
  active.value < 0
    ? 'Select a date'
    : props.dates[active.value] +
      ' ' +
      values.value.map((s) => s.name + ' ' + (s.usage ? exact(s.usage.total) : 'No record')).join(', '),
);
function measure() {
  const r = area.value?.getBoundingClientRect();
  if (r?.width) box.value = { x: r.left, y: r.top, width: r.width, height: r.height };
}
function clear() {
  active.value = -1;
  pinned.value = false;
}
function inspect(e: PointerEvent) {
  if (pinned.value || (e.pointerType === 'touch' && !e.buttons)) return;
  active.value = Math.round(
    Math.max(0, Math.min(1, (e.clientX - box.value.x) / box.value.width)) * (props.dates.length - 1),
  );
}
function pin(e: PointerEvent) {
  if (pinned.value && e.pointerType !== 'touch') {
    clear();
    return;
  }
  pinned.value = false;
  inspect(e);
  try {
    area.value?.setPointerCapture(e.pointerId);
  } catch {
    /* Synthetic input may not have capture. */
  }
  pinned.value = e.pointerType !== 'touch';
}
function keydown(e: KeyboardEvent) {
  if (isStarMapOpen.value || !area.value?.offsetWidth) return;
  if (e.key === 'Escape' && active.value >= 0) {
    e.preventDefault();
    clear();
  }
}
function step(dir: number) {
  active.value = Math.max(
    0,
    Math.min(
      props.dates.length - 1,
      active.value < 0 ? (dir > 0 ? 0 : props.dates.length - 1) : active.value + dir,
    ),
  );
  pinned.value = true;
}
function outside(e: PointerEvent) {
  if (!area.value?.contains(e.target as Node)) clear();
}
const observer = new ResizeObserver(measure);
onMounted(() => {
  measure();
  observer.observe(area.value!);
  window.addEventListener('keydown', keydown, true);
  window.addEventListener('pointerdown', outside);
});
onBeforeUnmount(() => {
  observer.disconnect();
  window.removeEventListener('keydown', keydown, true);
  window.removeEventListener('pointerdown', outside);
  emit('plot', null);
});
watch(key, clear);
watch(
  [lines, box, active, sceneReady],
  () => {
    if (box.value.width) emit('plot', { ...box.value, key: key.value, lines: lines.value, active: active.value });
  },
  { flush: 'post' },
);
</script>

<template>
  <section
    ref="area"
    class="chart"
    tabindex="0"
    role="slider"
    aria-label="Daily token usage"
    :aria-valuenow="Math.max(0, active)"
    aria-valuemin="0"
    :aria-valuemax="dates.length - 1"
    :aria-valuetext="description"
    @pointermove="inspect"
    @pointerdown="pin"
    @pointercancel="clear"
    @pointerleave="!pinned && $event.pointerType !== 'touch' && clear()"
    @keydown.left.prevent="step(-1)"
    @keydown.right.prevent="step(1)"
    @blur="clear"
  >
    <svg v-if="sceneError" class="fallback" viewBox="0 0 1000 300" preserveAspectRatio="none">
      <g v-for="line in lines" :key="line.color" :stroke="line.color" fill="none">
        <polyline
          v-for="(segment, i) in line.segments"
          :key="i"
          stroke-width="2"
          :points="segment.map((p) => [p.x * 1000, p.y * 300].join(',')).join(' ')"
        />
        <circle
          v-for="(p, i) in line.points.filter(Boolean)"
          :key="'p' + i"
          :cx="p!.x * 1000"
          :cy="p!.y * 300"
          r="4"
        />
      </g>
    </svg>
    <div class="axis">
      <span v-for="i in ticks" :key="i" :style="{ left: ratio(i) * 100 + '%' }">{{ dateLabel(dates[i]) }}</span>
    </div>
    <div v-for="(line, j) in lines" :key="j" class="haloes">
      <i
        v-if="line.points[active]"
        class="selected"
        :class="{ second: j === 1 }"
        :style="{ left: focusX + 'px', top: line.points[active]!.y * 100 + '%', color: line.color }"
      />
    </div>
    <template v-if="active >= 0">
      <div class="guide" :style="{ left: focusX + 'px', top: (values[0].usage ? focusY : 0) + 'px' }" />
      <svg class="leader" v-if="values[0].usage && box.width >= 520">
        <line :x1="focusX" :y1="focusY" :x2="focusX + (flip ? -36 : 36)" :y2="parseFloat(tooltipStyle.top) + 56" />
      </svg>
      <div class="tip" :style="tooltipStyle" :class="{ paired: values.length === 2 }">
        <small>{{ dateLabel(dates[active]) }} {{ dates[active].slice(0, 4) }} <b v-if="pinned">◆</b></small>
        <template v-if="values[0].usage">
          <template v-if="values.length === 1">
            <strong>{{ exact(values[0].usage.total) }} <em>tokens</em></strong>
            <div v-for="part in parts(values[0].usage)" :key="part.label">
              {{ part.label }} <span>{{ exact(part.value) }}</span>
            </div>
          </template>
          <template v-else>
            <div v-for="s in values" :key="s.name" :style="{ color: s.color }">
              <label>{{ s.name }}</label> <span>{{ exact(s.usage!.total) }}</span>
            </div>
            <div>
              Δ <span>{{ exact(Math.abs(values[0].usage.total - values[1].usage!.total)) }}</span>
            </div>
          </template>
        </template>
        <strong v-else>No record</strong>
      </div>
    </template>
  </section>
</template>

<style scoped>
.chart {
  position: absolute;
  inset: 32% var(--gutter) 41%;
  touch-action: none;
  cursor: crosshair;
  outline-offset: 10px;
  user-select: none;
}
.chart > * {
  pointer-events: none;
}
.fallback {
  width: 100%;
  height: 100%;
}
.axis {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(90deg, #e2ba7999, #fff0bf, #efd19980);
  box-shadow: 0 0 8px #ffb25060;
}
.axis span {
  position: absolute;
  transform: translateX(-50%);
  white-space: nowrap;
  top: 11px;
  font: 11px var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.15em;
  text-shadow: 0 1px 4px black;
}
.axis span::before {
  content: '';
  position: absolute;
  left: 50%;
  top: -15px;
  width: 1px;
  height: 9px;
  background: #ffe2ac;
}
.haloes i {
  position: absolute;
  width: 7px;
  height: 7px;
  transform: translate(-50%, -50%) rotate(45deg);
  box-shadow:
    0 0 4px currentColor,
    0 0 14px currentColor,
    inset 0 0 3px currentColor;
  border: 1px solid #fffafa;
}

.haloes i.second {
  border-radius: 50%;
}
.haloes i.selected {
  width: 13px;
  height: 13px;
  background: currentColor;
  z-index: 1;
}
.selected::after,
.selected::before {
  content: '';
  position: absolute;
  inset: -13px;
  border-radius: 50%;
  border: 1px solid currentColor;
}
.selected::before {
  inset: -18px;
  border-style: dotted;
}
.guide {
  position: absolute;
  bottom: 0;
  border-left: 1px dashed var(--accent);
}
.tip {
  position: absolute;
  z-index: 3;
  padding: 12px 16px;
  color: #fff5db;
  background: #06080ef5;
  border: 1px solid #d1a975aa;
  border-radius: 3px 15px 3px 3px;
  box-shadow: 0 12px 60px #0007;
}
.leader {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  stroke: var(--gold);
  stroke-width: 1;
}
.tip small {
  font: 11px var(--mono);
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--accent);
}
.tip strong {
  display: block;
  font: 24px/1.3 var(--font-ui);
  margin: 4px 0;
}
.tip em {
  font-size: 16px;
}
.tip div {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font: 12px/1.6 var(--mono);
  color: #c7cbd5;
}
.tip label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (max-width: 760px) {
  .chart {
    inset: 39% 8% 39%;
  }
  .axis span {
    font-size: 10px;
  }
  .tip {
    padding: 8px 10px;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    align-items: center;
    gap: 2px 6px;
  }
  .tip small {
    font-size: 10px;
    letter-spacing: 0.02em;
  }
  .tip strong {
    grid-column: 2/4;
    text-align: right;
    font-size: 18px;
    margin: 0;
  }
  .tip em {
    font-size: 13px;
  }
  .tip:not(.paired) div {
    display: block;
    font-size: 11px;
  }
  .tip:not(.paired) div span {
    display: block;
  }
  .tip.paired {
    grid-template-columns: 1fr 1fr;
  }
  .tip.paired div {
    font-size: 11px;
    min-width: 0;
  }
  .tip.paired div:nth-child(2),
  .tip.paired div:nth-child(3) {
    grid-column: 1/3;
  }
  .tip.paired div:last-child {
    grid-column: 2;
    grid-row: 1;
  }
  .haloes i {
    width: 5px;
    height: 5px;
  }
}
@media (max-height: 690px) {
  .chart {
    top: 43%;
    bottom: 41%;
  }
}
@media (max-width: 760px) and (max-height: 750px) {
  .tip {
    padding: 4px 8px;
    line-height: 1;
  }
  .tip div {
    line-height: 1.25;
  }
}
</style>
