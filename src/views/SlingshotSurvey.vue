<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { getLunarLab } from '@/data/lunarLabs';

const lab = getLunarLab('slingshot');
const [height, speed] = lab.controls;
const altitude = ref(height.defaultValue);
const velocity = ref(speed.defaultValue);
const notes = ref(false);
const elapsed = ref(0);
const running = ref(false);
const clamp01 = (t: number) => Math.max(0, Math.min(t, 1));

// Two-body flyby in the Moon's frame. Solve the hyperbolic Kepler
// equation at evenly spaced times, so the tracer speeds up at periapsis.
const orbit = computed(() => {
  const a = 4902.8 / velocity.value ** 2;
  const e = 1 + (1737.4 + altitude.value) / a;
  const b = Math.sqrt(e * e - 1);
  const unit = a * 0.045;
  const limit = Math.asinh(348 / (b * unit));
  const maxTime = e * Math.sinh(limit) - limit;
  const points = Array.from({ length: 241 }, (_, i) => {
    const m = (i / 120 - 1) * maxTime;
    let h = Math.asinh(m / e);
    for (let j = 0; j < 7; j++) h -= (e * Math.sinh(h) - h - m) / (e * Math.cosh(h) - 1);
    const x = b * Math.sinh(h) * unit;
    const y = (Math.cosh(h) - e) * unit;
    return { x: x * Math.cos(0.24) + y * Math.sin(0.24), y: y * Math.cos(0.24) - x * Math.sin(0.24) };
  });
  // Preserve shape even for the slowest, most strongly deflected pass.
  const fit = Math.min(1, 215 / Math.max(1, ...points.map((p) => p.y)));
  for (const p of points) {
    p.x *= fit;
    p.y *= fit;
  }
  return { points, turn: ((360 / Math.PI) * Math.asin(1 / e)).toFixed(1) };
});

const coordinates = computed(() => orbit.value.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`));
const path = computed(() => coordinates.value.join(' '));
const tracer = computed(() => {
  const t = elapsed.value * 240;
  const i = Math.min(239, Math.floor(t));
  const p = orbit.value.points[i];
  const q = orbit.value.points[i + 1];
  return { x: p.x + (q.x - p.x) * (t - i), y: p.y + (q.y - p.y) * (t - i) };
});
const trail = computed(() => {
  if (!elapsed.value) return '';
  const head = tracer.value;
  return `${coordinates.value.slice(0, Math.floor(elapsed.value * 240) + 1).join(' ')} ${head.x},${head.y}`;
});

let frame = 0;
function pause() {
  cancelAnimationFrame(frame);
  running.value = false;
}
function reset() {
  pause();
  altitude.value = height.defaultValue;
  velocity.value = speed.defaultValue;
  elapsed.value = 0;
}
function run() {
  if (running.value) return pause();
  if (elapsed.value === 1) elapsed.value = 0;
  const start = performance.now() - elapsed.value * 5200;
  running.value = true;
  function tick(now: number) {
    elapsed.value = clamp01((now - start) / 5200);
    if (elapsed.value < 1) frame = requestAnimationFrame(tick);
    else pause();
  }
  frame = requestAnimationFrame(tick);
}

watch([velocity, altitude], () => {
  pause();
  elapsed.value = 0;
});
onBeforeUnmount(pause);
</script>

<template>
  <div class="station-layer">
    <svg viewBox="-500 -400 1000 800" class="trajectory" role="img" aria-label="Simulated lunar flyby">
      <defs>
        <filter id="trace-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>
      <g fill="none" stroke="#b1fff3" stroke-width=".9" opacity=".52" stroke-dasharray="2 6">
        <ellipse v-for="r in [78, 142, 213]" :key="r" :rx="r" :ry="r * 0.63" />
        <path d="M -240 0 H240 M0 -160 V160" opacity=".6" />
      </g>
      <circle r="5" fill="#a4fff9" />
      <circle r="13" fill="none" stroke="#ccfffa" stroke-width=".8" opacity=".6" />
      <g fill="none" stroke="#abfff4">
        <polyline :points="path" stroke-width="5" opacity=".53" filter="url(#trace-glow)" />
        <polyline :points="path" stroke="#021018" stroke-width="3.5" opacity=".62" />
        <polyline :points="path" stroke-dasharray="6 5" stroke-width="1.65" />
        <polyline v-if="trail" :points="trail" stroke-width="2" />
        <circle
          v-for="i in [0, 82, 158, 240]"
          :key="i"
          :cx="orbit.points[i].x"
          :cy="orbit.points[i].y"
          r="5"
          style="filter: drop-shadow(0 0 1px #001219)"
        />
      </g>
      <g :transform="'translate(' + tracer.x + ' ' + tracer.y + ')'">
        <circle r="12" fill="#bcfff4" filter="url(#trace-glow)" />
        <circle r="4.6" fill="white" stroke="#06252e" stroke-width="1.5" />
      </g>
    </svg>

    <header>
      <small>{{ lab.displayCode }}　/　{{ lab.craterName.toUpperCase() }}　 ·　{{ lab.coordDisplay }}</small>
      <h1>{{ lab.title }}</h1>
      <button
        type="button"
        class="notes-toggle"
        aria-controls="flyby-notes"
        :aria-expanded="notes"
        @click="notes = !notes"
      >
        {{ notes ? '−' : '＋' }}　Field Notes
      </button>
      <aside v-if="notes" id="flyby-notes" class="notes">
        <small>{{ lab.fieldNotesLabel }}</small>
        <p v-for="line in lab.notes" :key="line">{{ line }}</p>
        <code>δ = 2 asin(1 / e)　·　{{ orbit.turn }}°</code>
      </aside>
    </header>

    <div class="instrument">
      <div class="instrument-inner">
        <small><i /> Parameters</small>
        <label>
          Velocity <output>{{ velocity.toFixed(2) }} km/s</output>
          <input
            v-model.number="velocity"
            type="range"
            :min="speed.min"
            :max="speed.max"
            :step="speed.step"
            :style="{ '--fill': ((velocity - speed.min) / (speed.max - speed.min)) * 100 + '%' }"
            aria-label="Velocity"
          />
        </label>
        <label>
          Periapsis <output>{{ altitude }} km</output>
          <input
            v-model.number="altitude"
            type="range"
            :min="height.min"
            :max="height.max"
            :step="height.step"
            :style="{ '--fill': ((altitude - height.min) / (height.max - height.min)) * 100 + '%' }"
            aria-label="Periapsis altitude"
          />
        </label>
        <div class="angle">Deflection <output>{{ orbit.turn }}°</output></div>
        <div class="buttons">
          <button type="button" class="run" @click="run">
            {{ running ? 'Ⅱ　Pause' : elapsed === 1 ? '▷　Replay' : elapsed ? '▷　Resume' : '▷　Run simulation' }}
          </button>
          <button type="button" aria-label="Reset simulation" @click="reset">↺</button>
        </div>
      </div>
    </div>
  </div>
</template>
