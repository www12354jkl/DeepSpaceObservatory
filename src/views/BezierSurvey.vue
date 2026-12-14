<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { getLunarLab } from '@/data/lunarLabs';

interface Point2D {
  x: number;
  y: number;
}

const lab = getLunarLab('bezier');
const [liftCtrl, scrubCtrl] = lab.controls;

const lift = ref(liftCtrl.defaultValue);
const progress = ref(scrubCtrl.defaultValue);
const retarget = ref(false);
const flying = ref(false);
const notes = ref(false);

const FLIGHT_DURATION_MS = 4800;

const clamp01 = (t: number) => Math.max(0, Math.min(t, 1));

// Matches SolarEngine.ts flight easing and derivative speed curve exactly.
function smootherstep(x: number, min: number, max: number): number {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeFlight(u: number): number {
  const w = 1 - Math.pow(1 - clamp01(u), 1.28);
  return smootherstep(w, 0, 1);
}

function easeFlightDerivative(u: number): number {
  const cu = clamp01(u);
  if (cu <= 0 || cu >= 1) return 0;
  const oneMinusU = 1 - cu;
  const w = 1 - Math.pow(oneMinusU, 1.28);
  const dwDu = 1.28 * Math.pow(oneMinusU, 0.28);
  const dsDw = 30 * w * w * (1 - w) * (1 - w);
  return dsDw * dwDu;
}

function evalCubic(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function evalCubicDeriv(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: 3 * mt * mt * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * mt * mt * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
  };
}

const liftFill = computed(
  () => `${clamp01((lift.value - liftCtrl.min) / (liftCtrl.max - liftCtrl.min)) * 100}%`,
);
const progressFill = computed(
  () => `${clamp01((progress.value - scrubCtrl.min) / (scrubCtrl.max - scrubCtrl.min)) * 100}%`,
);

// Main spline geometry (depends only on Arc Lift)
const spline = computed(() => {
  const p0: Point2D = { x: -318, y: 118 };
  const p3: Point2D = { x: 242, y: -124 };
  const p1: Point2D = { x: -162, y: 70 - lift.value * 182 };
  const p2: Point2D = { x: 86, y: -22 - lift.value * 124 };
  const chordLen = Math.hypot(p3.x - p0.x, p3.y - p0.y);

  const samples = Array.from({ length: 161 }, (_, i) => evalCubic(p0, p1, p2, p3, i / 160));
  const coords = samples.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`);
  const fullPath = coords.join(' ');

  // Equal-time velocity ticks (u = i / 24) to visualize smootherstep acceleration & braking density.
  const ticks = Array.from({ length: 23 }, (_, idx) => {
    const u = (idx + 1) / 24;
    const s = easeFlight(u);
    const pt = evalCubic(p0, p1, p2, p3, s);
    const d = evalCubicDeriv(p0, p1, p2, p3, s);
    const len = Math.max(1e-4, Math.hypot(d.x, d.y));
    const nx = (-d.y / len) * 5.2;
    const ny = (d.x / len) * 5.2;
    return {
      u,
      x1: (pt.x - nx).toFixed(1),
      y1: (pt.y - ny).toFixed(1),
      x2: (pt.x + nx).toFixed(1),
      y2: (pt.y + ny).toFixed(1),
    };
  });

  return { p0, p1, p2, p3, chordLen, samples, coords, fullPath, ticks };
});

// Live probe kinematics, trail, bank reticle & C1 tangent-continuous retarget branch
const kinematics = computed(() => {
  const { p0, p1, p2, p3, chordLen, coords } = spline.value;
  const u = clamp01(progress.value / 100);
  const s = easeFlight(u);
  const dsDu = easeFlightDerivative(u);

  const pos = evalCubic(p0, p1, p2, p3, s);
  const deriv = evalCubicDeriv(p0, p1, p2, p3, s);
  const derivLen = Math.max(1e-4, Math.hypot(deriv.x, deriv.y));
  const tx = deriv.x / derivLen;
  const ty = deriv.y / derivLen;
  const headingDeg = (Math.atan2(ty, tx) * 180) / Math.PI;

  // Authentic SolarEngine bank roll coupled gently with arc lift.
  const rollDeg = 3.0 * Math.sin(Math.PI * s) * (0.45 + 0.65 * lift.value);
  const bankVisualDeg = rollDeg * 3.4;

  // Normalized curve speed (0.00x at endpoints, ~2.0x peak cruise).
  const speedMult = (derivLen * dsDu) / chordLen;
  const speedNorm = clamp01(speedMult / 2.3);
  const arrowLen = 24 + speedNorm * 24;

  // Illuminated progress trail up to current eased parameter s.
  let trail = '';
  if (s > 0.001) {
    const idx = Math.floor(s * 160);
    trail = `${coords.slice(0, idx + 1).join(' ')} ${pos.x.toFixed(2)},${pos.y.toFixed(2)}`;
  }

  // C1 tangent-continuous mid-flight retarget spline starting strictly along B'(s).
  const q0 = pos;
  const q3: Point2D = { x: 204, y: 150 };
  const tangentLen = 54 + speedNorm * 72;
  const q1: Point2D = { x: q0.x + tx * tangentLen, y: q0.y + ty * tangentLen };
  const q2: Point2D = { x: q3.x - 82, y: q3.y + 42 - lift.value * 30 };

  const branchSamples = Array.from({ length: 97 }, (_, i) => evalCubic(q0, q1, q2, q3, i / 96));
  const branchPath = branchSamples.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const branchTicks = Array.from({ length: 11 }, (_, idx) => {
    const bu = (idx + 1) / 12;
    const bs = easeFlight(bu);
    const bp = evalCubic(q0, q1, q2, q3, bs);
    const bd = evalCubicDeriv(q0, q1, q2, q3, bs);
    const bl = Math.max(1e-4, Math.hypot(bd.x, bd.y));
    const bnx = (-bd.y / bl) * 4.5;
    const bny = (bd.x / bl) * 4.5;
    return {
      idx,
      x1: (bp.x - bnx).toFixed(1),
      y1: (bp.y - bny).toFixed(1),
      x2: (bp.x + bnx).toFixed(1),
      y2: (bp.y + bny).toFixed(1),
    };
  });

  return {
    u,
    s,
    pos,
    headingDeg,
    rollDeg,
    bankVisualDeg,
    speedMult,
    arrowLen,
    trail,
    branch: { q0, q1, q2, q3, path: branchPath, ticks: branchTicks },
  };
});

const rollLabel = computed(() => {
  const r = kinematics.value.rollDeg;
  if (Math.abs(r) < 0.05) return '0.0°';
  return `${r > 0 ? '+' : ''}${r.toFixed(1)}°`;
});

const speedLabel = computed(() => `${kinematics.value.speedMult.toFixed(2)}×`);

let frame = 0;
function pause() {
  cancelAnimationFrame(frame);
  flying.value = false;
}

function handleScrubInput(event: Event) {
  pause();
  progress.value = Number((event.target as HTMLInputElement).value);
}

function reset() {
  pause();
  lift.value = liftCtrl.defaultValue;
  progress.value = scrubCtrl.defaultValue;
  retarget.value = false;
}

function toggleFlight() {
  if (flying.value) return pause();
  const startU = progress.value >= 99.5 ? 0 : clamp01(progress.value / 100);
  const startTime = performance.now() - startU * FLIGHT_DURATION_MS;
  flying.value = true;

  function tick(now: number) {
    const u = clamp01((now - startTime) / FLIGHT_DURATION_MS);
    progress.value = Math.round(u * 1000) / 10;
    if (u < 1) {
      frame = requestAnimationFrame(tick);
    } else {
      progress.value = 100;
      pause();
    }
  }
  frame = requestAnimationFrame(tick);
}

onBeforeUnmount(pause);
</script>

<template>
  <div class="station-layer">
    <svg
      viewBox="-500 -400 1000 800"
      class="trajectory"
      role="img"
      aria-label="Tycho Crater cubic Bezier orbital flight spline"
    >
      <defs>
        <filter id="bezier-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <filter id="bezier-amber-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>

      <!-- Concentric dashed topographic reticle anchored over Tycho central peak -->
      <g fill="none" stroke="#b1fff3" stroke-width=".9" opacity=".48" stroke-dasharray="2 6">
        <ellipse v-for="r in [84, 154, 224]" :key="r" :rx="r" :ry="r * 0.68" />
        <path d="M -248 0 H 248 M 0 -168 V 168" opacity=".55" />
      </g>
      <circle r="4.6" fill="#a4fff9" />
      <circle r="12.5" fill="none" stroke="#ccfffa" stroke-width=".8" opacity=".55" />

      <!-- Control-tangent arms P0-P1 and P3-P2 + glowing handles -->
      <g fill="none" stroke="#9cd8ff" stroke-width="1.05" stroke-dasharray="3 5" opacity=".58">
        <line :x1="spline.p0.x" :y1="spline.p0.y" :x2="spline.p1.x" :y2="spline.p1.y" />
        <line :x1="spline.p3.x" :y1="spline.p3.y" :x2="spline.p2.x" :y2="spline.p2.y" />
      </g>

      <g v-for="(handle, idx) in [spline.p1, spline.p2]" :key="idx" :transform="`translate(${handle.x.toFixed(1)} ${handle.y.toFixed(1)})`">
        <circle r="8.5" fill="none" stroke="#abfff4" stroke-width=".8" opacity=".4" />
        <circle r="4.2" fill="#071620" stroke="#abfff4" stroke-width="1.5" />
        <text y="-13" class="node-label" text-anchor="middle">{{ idx === 0 ? 'P₁' : 'P₂' }}</text>
      </g>

      <!-- Main cubic Bezier flight spline (glow, dark contrast backing, dashed guide, illuminated trail) -->
      <g fill="none" stroke="#abfff4">
        <polyline :points="spline.fullPath" stroke-width="5" opacity=".5" filter="url(#bezier-glow)" />
        <polyline :points="spline.fullPath" stroke="#021018" stroke-width="3.6" opacity=".62" />
        <polyline :points="spline.fullPath" stroke-dasharray="6 5" stroke-width="1.6" />
        <polyline v-if="kinematics.trail" :points="kinematics.trail" stroke="#d8fffb" stroke-width="2.2" />
      </g>

      <!-- Equal-time velocity ticks (smootherstep density along spline) -->
      <g stroke="#abfff4" stroke-width="1.05">
        <line
          v-for="tk in spline.ticks"
          :key="tk.u"
          :x1="tk.x1"
          :y1="tk.y1"
          :x2="tk.x2"
          :y2="tk.y2"
          :opacity="tk.u <= kinematics.u ? 0.92 : 0.36"
        />
      </g>

      <!-- Departure (P0) & Arrival (P3) orbital nodes -->
      <g :transform="`translate(${spline.p0.x} ${spline.p0.y})`">
        <circle r="5.5" fill="#071620" stroke="#abfff4" stroke-width="1.7" style="filter: drop-shadow(0 0 2px #001219)" />
        <text y="20" class="node-label" text-anchor="middle">P₀ · DEPART</text>
      </g>
      <g :transform="`translate(${spline.p3.x} ${spline.p3.y})`">
        <circle r="5.5" fill="#071620" stroke="#abfff4" stroke-width="1.7" style="filter: drop-shadow(0 0 2px #001219)" />
        <text y="20" class="node-label" text-anchor="middle">P₃ · ARRIVE</text>
      </g>

      <!-- Interactive C1 tangent-continuous mid-flight Retarget branch (warm amber-gold) -->
      <g v-if="retarget" class="retarget-branch">
        <line
          :x1="kinematics.branch.q0.x"
          :y1="kinematics.branch.q0.y"
          :x2="kinematics.branch.q1.x"
          :y2="kinematics.branch.q1.y"
          stroke="#ffd18a"
          stroke-width="1.15"
          stroke-dasharray="3 4"
          opacity=".75"
        />
        <circle
          :cx="kinematics.branch.q1.x"
          :cy="kinematics.branch.q1.y"
          r="3.8"
          fill="#1b1106"
          stroke="#ffd18a"
          stroke-width="1.4"
        />
        <polyline
          :points="kinematics.branch.path"
          fill="none"
          stroke="#ffae52"
          stroke-width="5.2"
          opacity=".48"
          filter="url(#bezier-amber-glow)"
        />
        <polyline
          :points="kinematics.branch.path"
          fill="none"
          stroke="#1c0d02"
          stroke-width="3.6"
          opacity=".68"
        />
        <polyline
          :points="kinematics.branch.path"
          fill="none"
          stroke="#ffd28a"
          stroke-width="1.9"
          stroke-dasharray="6 4"
        />
        <g stroke="#ffd28a" stroke-width="1" opacity=".72">
          <line
            v-for="bt in kinematics.branch.ticks"
            :key="bt.idx"
            :x1="bt.x1"
            :y1="bt.y1"
            :x2="bt.x2"
            :y2="bt.y2"
          />
        </g>
        <g :transform="`translate(${kinematics.branch.q3.x} ${kinematics.branch.q3.y})`">
          <circle r="11" fill="#ffb860" opacity=".45" filter="url(#bezier-amber-glow)" />
          <circle r="5.5" fill="#1b1106" stroke="#ffd28a" stroke-width="1.8" />
          <text y="21" class="node-label amber-label" text-anchor="middle">C¹ RETARGET · P₃′</text>
        </g>
      </g>

      <!-- Spacecraft probe with attitude bank reticle & live tangent velocity arrow -->
      <g :transform="`translate(${kinematics.pos.x.toFixed(2)} ${kinematics.pos.y.toFixed(2)})`">
        <!-- Tangent velocity arrow -->
        <g :transform="`rotate(${kinematics.headingDeg.toFixed(2)})`">
          <line x1="7" y1="0" :x2="kinematics.arrowLen.toFixed(1)" y2="0" stroke="#021018" stroke-width="3.2" opacity=".55" />
          <line
            x1="7"
            y1="0"
            :x2="kinematics.arrowLen.toFixed(1)"
            y2="0"
            :stroke="retarget ? '#ffd694' : '#c6fff8'"
            stroke-width="1.6"
          />
          <path
            :d="`M ${(kinematics.arrowLen - 7).toFixed(1)} -3.8 L ${(kinematics.arrowLen + 1).toFixed(1)} 0 L ${(kinematics.arrowLen - 7).toFixed(1)} 3.8`"
            fill="none"
            :stroke="retarget ? '#ffd694' : '#c6fff8'"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </g>

        <!-- Attitude bank reticle (horizontal wing bar rotating live with rollDeg) -->
        <g :transform="`rotate(${kinematics.bankVisualDeg.toFixed(2)})`" opacity=".92">
          <path
            d="M -21 -2.5 V 0 H -8 M 8 0 H 21 V -2.5"
            fill="none"
            stroke="#021018"
            stroke-width="3"
            opacity=".55"
          />
          <path
            d="M -21 -2.5 V 0 H -8 M 8 0 H 21 V -2.5"
            fill="none"
            stroke="#abfff4"
            stroke-width="1.4"
            stroke-linecap="round"
          />
        </g>

        <circle r="12" :fill="retarget ? '#ffd596' : '#bcfff4'" filter="url(#bezier-glow)" />
        <circle r="4.6" fill="white" stroke="#06252e" stroke-width="1.5" />
      </g>
    </svg>

    <header>
      <small>{{ lab.displayCode }}　/　{{ lab.craterName.toUpperCase() }}　 ·　{{ lab.coordDisplay }}</small>
      <h1>{{ lab.title }}</h1>
      <button
        type="button"
        class="notes-toggle"
        aria-controls="bezier-notes"
        :aria-expanded="notes"
        @click="notes = !notes"
      >
        {{ notes ? '−' : '＋' }}　Field Notes
      </button>
      <aside v-if="notes" id="bezier-notes" class="notes">
        <small>{{ lab.fieldNotesLabel }}</small>
        <p v-for="line in lab.notes" :key="line">{{ line }}</p>
        <code>B(u)　·　roll = {{ rollLabel }}　·　lift = {{ lift.toFixed(2) }}×</code>
      </aside>
    </header>

    <div class="instrument">
      <div class="instrument-inner">
        <small><i /> Parameters</small>
        <label>
          Arc Lift <output>{{ lift.toFixed(2) }}×</output>
          <input
            v-model.number="lift"
            type="range"
            :min="liftCtrl.min"
            :max="liftCtrl.max"
            :step="liftCtrl.step"
            :style="{ '--fill': liftFill }"
            aria-label="Arc Lift"
          />
        </label>
        <label>
          Flight Scrub <output>{{ Math.round(progress) }}%</output>
          <input
            type="range"
            :value="progress"
            :min="scrubCtrl.min"
            :max="scrubCtrl.max"
            :step="scrubCtrl.step"
            :style="{ '--fill': progressFill }"
            aria-label="Flight Scrub"
            @input="handleScrubInput"
          />
        </label>
        <div class="angle dual-telemetry">
          <span>Bank Roll <output>{{ rollLabel }}</output></span>
          <span>Speed <output>{{ speedLabel }}</output></span>
        </div>
        <div class="buttons bezier-buttons">
          <button type="button" class="run" @click="toggleFlight">
            {{ flying ? 'Ⅱ　Pause' : '▷　Fly Spline' }}
          </button>
          <button
            type="button"
            class="retarget-btn"
            :class="{ 'is-active': retarget }"
            :aria-pressed="retarget"
            @click="retarget = !retarget"
          >
            ⚡ Retarget
          </button>
          <button type="button" aria-label="Reset flight spline" @click="reset">↺</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.node-label {
  fill: #d0fff8;
  font: 10px var(--mono);
  letter-spacing: 1.4px;
  filter: drop-shadow(0 1px 4px #02080f);
}

.amber-label {
  fill: #ffd89c;
}

.instrument .angle.dual-telemetry {
  grid-template-columns: auto auto;
  justify-content: space-between;
  font-size: clamp(11px, 0.92vw, 12px);
  white-space: nowrap;
}

.instrument .angle.dual-telemetry output {
  color: #eef6ff;
  margin-left: 5px;
}

.instrument .buttons.bezier-buttons {
  gap: 7px;
  font-size: clamp(11.5px, 0.95vw, 13.5px);
}

.instrument .buttons.bezier-buttons button {
  padding: 10px 8px;
  white-space: nowrap;
}

.instrument .buttons.bezier-buttons button.retarget-btn.is-active {
  border-color: #ffd088cc;
  background: #ffb45724;
  color: #ffe2b3;
  box-shadow: 0 0 14px #ffa84438;
}

.instrument .buttons.bezier-buttons button.retarget-btn.is-active:hover {
  border-color: #ffe0aa;
  background: #ffb45736;
  color: #fff2d8;
}
</style>
