<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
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
const pinPulse = ref(false);
const kbFocus = ref(false);
let pulseTimer = 0;
let lastInputKeyboard = false;

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const TIP_WIDTH = 242;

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
const ratio = (i: number) => (props.dates.length > 1 ? i / (props.dates.length - 1) : 0);
const isDesktopChart = computed(() => box.value.width >= 520);

const targetX = computed(() => (active.value >= 0 ? ratio(active.value) * box.value.width : 0));
const targetSeriesY = computed(() =>
  lines.value.map((line) => {
    const pt = active.value >= 0 ? line.points[active.value] : null;
    return pt ? pt.y * box.value.height : null;
  }),
);
const targetY = computed(() => {
  const valid = targetSeriesY.value.filter((v): v is number => v !== null);
  return valid.length ? Math.min(...valid) : box.value.height;
});

const targetTip = computed(() => {
  if (!isDesktopChart.value) {
    return { x: 0, y: box.value.height + 32 };
  }
  const flip = targetX.value > box.value.width * 0.54;
  const rawLeft = targetX.value + (flip ? -TIP_WIDTH - 36 : 36);
  const clampedX = Math.max(0, Math.min(Math.max(0, box.value.width - TIP_WIDTH), rawLeft));
  const maxY = Math.max(-28, box.value.height - 132);
  const clampedY = Math.max(-28, Math.min(maxY, targetY.value - 96));
  return { x: clampedX, y: clampedY };
});

// Self-stopping dual-weight magnetic spring damping (0% idle CPU, compositor-only translate3d)
const reticleX = ref(0);
const reticleY = ref(0);
const reticleSeriesY = ref<(number | null)[]>([]);
const tipX = ref(0);
const tipY = ref(0);
let springRaf = 0;
let lastFrameTime = 0;

function stopSpring() {
  if (springRaf) {
    window.cancelAnimationFrame(springRaf);
    springRaf = 0;
  }
  lastFrameTime = 0;
}

function snapSpringToTarget() {
  stopSpring();
  reticleX.value = targetX.value;
  reticleY.value = targetY.value;
  reticleSeriesY.value = [...targetSeriesY.value];
  tipX.value = targetTip.value.x;
  tipY.value = targetTip.value.y;
}

function stepSpring(now: number) {
  springRaf = 0;
  if (active.value < 0) return;
  if (reducedMotionQuery.matches) {
    snapSpringToTarget();
    return;
  }
  const dt = lastFrameTime ? Math.min((now - lastFrameTime) / 1000, 0.05) : 0.016;
  lastFrameTime = now;

  const kReticle = 1 - Math.exp(-dt / 0.05);
  const kTip = 1 - Math.exp(-dt / 0.088);

  const tx = targetX.value;
  const ty = targetY.value;
  const tTip = targetTip.value;
  const tSeries = targetSeriesY.value;

  reticleX.value += (tx - reticleX.value) * kReticle;
  reticleY.value += (ty - reticleY.value) * kReticle;
  tipX.value += (tTip.x - tipX.value) * kTip;
  tipY.value += (tTip.y - tipY.value) * kTip;

  let seriesSettled = true;
  const nextSeries = tSeries.map((goal, i) => {
    if (goal === null) return null;
    const prev = reticleSeriesY.value[i];
    if (prev === null || prev === undefined) return goal;
    const val = prev + (goal - prev) * kReticle;
    if (Math.abs(goal - val) > 0.08) seriesSettled = false;
    return val;
  });
  reticleSeriesY.value = nextSeries;

  const settled =
    seriesSettled &&
    Math.abs(tx - reticleX.value) <= 0.08 &&
    Math.abs(ty - reticleY.value) <= 0.08 &&
    Math.abs(tTip.x - tipX.value) <= 0.08 &&
    Math.abs(tTip.y - tipY.value) <= 0.08;

  if (settled) {
    snapSpringToTarget();
    return;
  }
  springRaf = window.requestAnimationFrame(stepSpring);
}

function scheduleSpring() {
  if (active.value < 0) {
    stopSpring();
    return;
  }
  if (reducedMotionQuery.matches || !isDesktopChart.value) {
    snapSpringToTarget();
    return;
  }
  if (!springRaf) {
    lastFrameTime = 0;
    springRaf = window.requestAnimationFrame(stepSpring);
  }
}

watch(
  active,
  (next, prev) => {
    if (next < 0) {
      stopSpring();
    } else if (prev === undefined || prev < 0 || reducedMotionQuery.matches) {
      snapSpringToTarget();
    } else {
      scheduleSpring();
    }
  },
  { flush: 'sync' },
);

watch([targetX, targetY, targetTip], () => {
  if (active.value >= 0) scheduleSpring();
});

const tooltipStyle = computed(() => {
  if (!isDesktopChart.value) {
    return {
      width: '100%',
      transform: `translate3d(0px, ${(box.value.height + 32).toFixed(1)}px, 0)`,
    };
  }
  const sheenX = Math.max(0, Math.min(TIP_WIDTH, reticleX.value - tipX.value));
  const sheenY = Math.max(0, Math.min(148, reticleY.value - tipY.value));
  return {
    width: `${TIP_WIDTH}px`,
    transform: `translate3d(${tipX.value.toFixed(2)}px, ${tipY.value.toFixed(2)}px, 0)`,
    '--mx': `${sheenX.toFixed(1)}px`,
    '--my': `${sheenY.toFixed(1)}px`,
  };
});

const leaderAnchor = computed(() => {
  const tipCenterX = tipX.value + TIP_WIDTH * 0.5;
  const edgeX = reticleX.value <= tipCenterX ? tipX.value : tipX.value + TIP_WIDTH;
  const edgeY = tipY.value + 54;
  return { x: edgeX, y: edgeY };
});

const axisCursorStyle = computed(() => {
  const halfPill = 32;
  const clamped = Math.max(halfPill, Math.min(Math.max(halfPill, box.value.width - halfPill), reticleX.value));
  return { transform: `translate3d(${clamped.toFixed(2)}px, 0, 0) translateX(-50%)` };
});

function isTickOccluded(tickIndex: number): boolean {
  if (active.value < 0 || !box.value.width) return false;
  const tickX = ratio(tickIndex) * box.value.width;
  const minGap = isDesktopChart.value ? 66 : 54;
  return Math.abs(tickX - reticleX.value) < minGap;
}

const values = computed(() => props.series.map((s) => ({ ...s, usage: s.rows[active.value] })));
const description = computed(() =>
  active.value < 0
    ? 'Select a date'
    : props.dates[active.value] +
      ' ' +
      values.value.map((s) => s.name + ' ' + (s.usage ? exact(s.usage.total) : 'No record')).join(', '),
);

function indexFromClientX(clientX: number): number {
  if (!box.value.width || props.dates.length <= 1) return 0;
  const norm = Math.max(0, Math.min(1, (clientX - box.value.x) / box.value.width));
  return Math.round(norm * (props.dates.length - 1));
}

function triggerPinPulse() {
  if (reducedMotionQuery.matches) return;
  pinPulse.value = false;
  window.clearTimeout(pulseTimer);
  void window.requestAnimationFrame(() => {
    pinPulse.value = true;
    pulseTimer = window.setTimeout(() => {
      pinPulse.value = false;
    }, 260);
  });
}

function measure() {
  const r = area.value?.getBoundingClientRect();
  if (r?.width) {
    box.value = { x: r.left, y: r.top, width: r.width, height: r.height };
    if (active.value >= 0) snapSpringToTarget();
  }
}

function clear() {
  active.value = -1;
  pinned.value = false;
  pinPulse.value = false;
  stopSpring();
}

function inspect(e: PointerEvent) {
  if (pinned.value || (e.pointerType === 'touch' && !e.buttons)) return;
  active.value = indexFromClientX(e.clientX);
}

function pin(e: PointerEvent) {
  lastInputKeyboard = false;
  kbFocus.value = false;
  const idx = indexFromClientX(e.clientX);
  if (e.pointerType !== 'touch') {
    if (pinned.value && active.value === idx) {
      clear();
      return;
    }
    active.value = idx;
    pinned.value = true;
    triggerPinPulse();
  } else {
    pinned.value = false;
    active.value = idx;
  }
  try {
    area.value?.setPointerCapture(e.pointerId);
  } catch {
    /* Synthetic input may not have capture. */
  }
}

function keydown(e: KeyboardEvent) {
  if (e.key === 'Tab' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
    lastInputKeyboard = true;
  }
  if (isStarMapOpen.value || !area.value?.offsetWidth) return;
  if (e.key === 'Escape' && active.value >= 0) {
    e.preventDefault();
    clear();
  }
}

function handleFocus() {
  if (lastInputKeyboard) kbFocus.value = true;
}

function handleBlur() {
  kbFocus.value = false;
  clear();
}

function step(dir: number) {
  kbFocus.value = true;
  const maxIdx = Math.max(0, props.dates.length - 1);
  active.value = Math.max(
    0,
    Math.min(maxIdx, active.value < 0 ? (dir > 0 ? 0 : maxIdx) : active.value + dir),
  );
  pinned.value = true;
}

function jump(index: number) {
  kbFocus.value = true;
  const maxIdx = Math.max(0, props.dates.length - 1);
  active.value = Math.max(0, Math.min(maxIdx, index));
  pinned.value = true;
  triggerPinPulse();
}

function togglePinKeyboard() {
  if (active.value < 0) {
    jump(props.dates.length - 1);
    return;
  }
  if (pinned.value) {
    clear();
  } else {
    pinned.value = true;
    triggerPinPulse();
  }
}

function outside(e: PointerEvent) {
  lastInputKeyboard = false;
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
  stopSpring();
  window.clearTimeout(pulseTimer);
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
    :class="{ 'is-kb-focus': kbFocus }"
    tabindex="0"
    role="slider"
    aria-label="Daily token usage"
    :aria-valuenow="Math.max(0, active)"
    aria-valuemin="0"
    :aria-valuemax="Math.max(0, dates.length - 1)"
    :aria-valuetext="description"
    @pointermove="inspect"
    @pointerdown="pin"
    @pointercancel="clear"
    @pointerleave="!pinned && $event.pointerType !== 'touch' && clear()"
    @keydown.left.prevent="step($event.shiftKey ? -7 : -1)"
    @keydown.right.prevent="step($event.shiftKey ? 7 : 1)"
    @keydown.home.prevent="jump(0)"
    @keydown.end.prevent="jump(dates.length - 1)"
    @keydown.enter.prevent="togglePinKeyboard"
    @keydown.space.prevent="togglePinKeyboard"
    @focus="handleFocus"
    @blur="handleBlur"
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
      <span
        v-for="i in ticks"
        :key="i"
        :class="{ 'is-occluded': isTickOccluded(i) }"
        :style="{ left: ratio(i) * 100 + '%' }"
      >
        {{ dateLabel(dates[i]) }}
      </span>
      <span
        v-if="active >= 0 && dates[active]"
        class="axis-cursor"
        :class="{ 'is-pinned': pinned }"
        :style="axisCursorStyle"
        aria-hidden="true"
      >
        {{ dateLabel(dates[active]) }}
      </span>
    </div>

    <div v-for="(line, j) in lines" :key="j" class="haloes">
      <i
        v-if="active >= 0 && line.points[active] && reticleSeriesY[j] !== null && reticleSeriesY[j] !== undefined"
        class="selected"
        :class="{ second: j === 1, 'is-pinned': pinned, 'is-pin-pulse': pinPulse }"
        :style="{
          transform: `translate3d(${reticleX.toFixed(2)}px, ${reticleSeriesY[j]!.toFixed(2)}px, 0) translate(-50%, -50%) rotate(45deg)`,
          color: line.color,
        }"
      />
    </div>

    <template v-if="active >= 0">
      <div
        class="guide"
        :class="{ 'is-pinned': pinned }"
        :style="{
          transform: `translate3d(${reticleX.toFixed(2)}px, 0, 0)`,
          clipPath: `inset(${(values[0]?.usage ? Math.max(0, reticleY) : 0).toFixed(2)}px -10px -2px -10px)`,
        }"
      />
      <svg class="leader" v-if="values[0]?.usage && isDesktopChart" aria-hidden="true">
        <line :x1="reticleX" :y1="reticleY" :x2="leaderAnchor.x" :y2="leaderAnchor.y" />
        <circle :cx="leaderAnchor.x" :cy="leaderAnchor.y" r="2.2" fill="#f8d394" />
      </svg>
      <div class="tip" :style="tooltipStyle" :class="{ paired: values.length === 2, 'is-pinned': pinned }">
        <small>
          <span>{{ dateLabel(dates[active]) }} {{ dates[active].slice(0, 4) }}</span>
          <b v-if="pinned" class="pin-badge">◆ PINNED</b>
        </small>
        <template v-if="values[0]?.usage">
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
            <div class="delta-row">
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
  outline: none;
  user-select: none;
}
.chart.is-kb-focus:focus-visible::after {
  content: '';
  position: absolute;
  inset: -12px -12px -28px -12px;
  pointer-events: none;
  background:
    linear-gradient(#f8d394cc, #f8d394cc) left top / 14px 1px no-repeat,
    linear-gradient(#f8d394cc, #f8d394cc) left top / 1px 14px no-repeat,
    linear-gradient(#f8d394cc, #f8d394cc) right top / 14px 1px no-repeat,
    linear-gradient(#f8d394cc, #f8d394cc) right top / 1px 14px no-repeat,
    linear-gradient(#f8d394cc, #f8d394cc) left bottom / 14px 1px no-repeat,
    linear-gradient(#f8d394cc, #f8d394cc) left bottom / 1px 14px no-repeat,
    linear-gradient(#f8d394cc, #f8d394cc) right bottom / 14px 1px no-repeat,
    linear-gradient(#f8d394cc, #f8d394cc) right bottom / 1px 14px no-repeat;
  filter: drop-shadow(0 0 6px rgba(248, 211, 148, 0.45));
}
.chart.is-kb-focus:focus-visible .axis {
  box-shadow: 0 0 14px rgba(248, 211, 148, 0.65);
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
.axis > span:not(.axis-cursor) {
  position: absolute;
  transform: translateX(-50%);
  white-space: nowrap;
  top: 11px;
  font: 11px var(--mono);
  text-transform: uppercase;
  letter-spacing: 0.15em;
  text-shadow: 0 1px 4px black;
  transition: opacity 150ms ease;
}
.axis > span.is-occluded {
  opacity: 0;
}
.axis > span:not(.axis-cursor)::before {
  content: '';
  position: absolute;
  left: 50%;
  top: -15px;
  width: 1px;
  height: 9px;
  background: #ffe2ac;
}
.axis-cursor {
  position: absolute;
  left: 0;
  top: 6px;
  z-index: 2;
  padding: 2px 7px;
  border-radius: 3px;
  border: 1px solid #f5d29299;
  background: #060910f2;
  color: #ffe8bd;
  font: 10px/1.25 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  white-space: nowrap;
  box-shadow:
    0 4px 16px #00000099,
    0 0 10px #f8d3942e;
  will-change: transform;
}
.axis-cursor::before {
  content: '';
  position: absolute;
  left: 50%;
  top: -8px;
  width: 1px;
  height: 7px;
  background: #fff0c7;
  transform: translateX(-50%);
}
.axis-cursor.is-pinned {
  border-color: #ffe2a4cc;
  color: #fff5df;
  box-shadow:
    0 4px 18px #000000aa,
    0 0 14px #f8d39448;
}
.haloes i {
  position: absolute;
  left: 0;
  top: 0;
  width: 7px;
  height: 7px;
  box-shadow:
    0 0 4px currentColor,
    0 0 14px currentColor,
    inset 0 0 3px currentColor;
  border: 1px solid #fffafa;
  will-change: transform;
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
  transition: transform 220ms ease-out, opacity 220ms ease-out;
}
.selected::before {
  inset: -18px;
  border-style: dotted;
}
.selected.is-pinned::after {
  box-shadow: 0 0 10px currentColor;
}
@media (prefers-reduced-motion: no-preference) {
  .selected.is-pin-pulse::after {
    animation: pin-ring-pulse 260ms ease-out;
    animation: pin-ring-pulse 260ms linear(0, 0.52 18%, 1.09 48%, 0.98 76%, 1);
  }
}
@keyframes pin-ring-pulse {
  0% {
    transform: scale(0.76);
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}
.guide {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-left: 1px dashed color-mix(in srgb, var(--accent) 78%, transparent);
  will-change: transform, clip-path;
}
.guide.is-pinned {
  border-left-style: solid;
  border-left-color: color-mix(in srgb, var(--accent) 92%, white 8%);
  box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 36%, transparent);
}
.tip {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 3;
  padding: 12px 16px;
  color: #fff5db;
  background:
    radial-gradient(
      210px circle at var(--mx, 50%) var(--my, 50%),
      rgba(255, 224, 162, 0.14),
      transparent 72%
    ),
    #06080ef2;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid #d1a975aa;
  border-radius: 3px 15px 3px 3px;
  box-shadow:
    inset 0 1px 0 rgba(255, 238, 198, 0.18),
    0 12px 60px #0008;
  will-change: transform;
  font-variant-numeric: tabular-nums;
}
.tip.is-pinned {
  border-color: #f8d394cc;
  box-shadow:
    inset 0 1px 0 rgba(255, 240, 206, 0.28),
    0 14px 64px #0009,
    0 0 24px rgba(248, 211, 148, 0.14);
}
@media (prefers-reduced-motion: no-preference) {
  .tip {
    animation: tip-open 180ms ease-out both;
    animation: tip-open 240ms linear(0, 0.48 16%, 1.04 44%, 0.99 72%, 1) both;
  }
}
@keyframes tip-open {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
.leader {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  stroke: var(--gold);
  stroke-width: 1;
  opacity: 0.86;
}
.tip small {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: 11px var(--mono);
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--accent);
}
.pin-badge {
  font-weight: 500;
  font-size: 9.5px;
  letter-spacing: 0.14em;
  color: #ffe8b8;
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid rgba(248, 211, 148, 0.36);
  background: rgba(248, 211, 148, 0.1);
}
.tip strong {
  display: block;
  font: 24px/1.3 var(--font-ui);
  font-variant-numeric: lining-nums tabular-nums;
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
  font-variant-numeric: tabular-nums;
  color: #c7cbd5;
}
.tip .delta-row {
  margin-top: 3px;
  padding-top: 3px;
  border-top: 1px solid rgba(226, 185, 120, 0.2);
  color: #f3dbb0;
}
.tip label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (prefers-reduced-motion: reduce) {
  .selected::after,
  .selected::before,
  .axis > span:not(.axis-cursor) {
    transition: none;
  }
}
@media (max-width: 760px) {
  .chart {
    inset: 39% 8% 39%;
  }
  .axis > span:not(.axis-cursor) {
    font-size: 10px;
  }
  .axis-cursor {
    font-size: 9px;
    padding: 1px 5px;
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
  .pin-badge {
    display: none;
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
