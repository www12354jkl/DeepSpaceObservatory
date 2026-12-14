<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { getLunarLab } from '@/data/lunarLabs';

const props = defineProps<{
  terminatorParams: { sunAngle: number; scatter: number };
}>();

const emit = defineEmits<{
  'update:terminatorParams': [params: { sunAngle: number; scatter: number }];
}>();

const lab = getLunarLab('terminator');
const [sunCtrl, scatterCtrl] = lab.controls;
const notes = ref(false);
const sweeping = ref(false);

const SWEEP_MIN = -68;
const SWEEP_MAX = 68;
const SWEEP_DURATION_MS = 6000;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

const sunAngle = computed(() => props.terminatorParams.sunAngle);
const scatter = computed(() => props.terminatorParams.scatter);
const scatterNorm = computed(() => clamp(scatter.value / 100, 0, 1));

const sunAngleRounded = computed(() => Math.round(sunAngle.value));
const sunAngleLabel = computed(() => {
  const v = sunAngleRounded.value;
  return `${v > 0 ? '+' : ''}${v}°`;
});

const sunFill = computed(
  () => `${clamp(((sunAngle.value - sunCtrl.min) / (sunCtrl.max - sunCtrl.min)) * 100, 0, 100).toFixed(2)}%`,
);
const scatterFill = computed(
  () => `${clamp(((scatter.value - scatterCtrl.min) / (scatterCtrl.max - scatterCtrl.min)) * 100, 0, 100).toFixed(2)}%`,
);

// Twilight angular width (deg) and Earthshine fill index
const twilightDeg = computed(() => 1.2 + scatterNorm.value * 16.8);
const earthshinePct = computed(() => {
  const rad = (sunAngle.value * Math.PI) / 180;
  const nightBias = clamp(0.5 - Math.sin(rad) * 0.42, 0.08, 0.92);
  return Math.round(8 + nightBias * 22);
});

const twilightReadout = computed(() =>
  scatter.value <= 0
    ? 'Vacuum · Knife-edge'
    : `Rayleigh · ${twilightDeg.value.toFixed(1)}°`,
);

// Optical overlay geometry aligned to Mare Tranquillitatis bowl crater & relighting shader
const optical = computed(() => {
  const rad = (sunAngle.value * Math.PI) / 180;
  const sinA = Math.sin(rad);
  const cosA = Math.cos(rad);
  const s = scatterNorm.value;

  // 1) Terminator boundary meridian & Rayleigh twilight band
  // Synchronized with LunarSurveyScene.ts terminator shader displacement & curvature.
  const absSin = Math.abs(sinA);
  const deltaPx = -0.36 * sinA - 0.56 * Math.pow(absSin, 2.4) * Math.sign(sinA);
  const termX = clamp(deltaPx * 460, -345, 248);
  const curve = sinA * 24;
  const yTop = -202;
  const yBot = 196;
  const xEdge = termX + curve;
  const xMid = termX - curve;
  const meridianPath = `M ${xEdge.toFixed(1)} ${yTop} Q ${xMid.toFixed(1)} 0 ${xEdge.toFixed(1)} ${yBot}`;

  const scatterCurve = Math.pow(s, 0.85);
  const bandHalf = s <= 0 ? 0 : 12 + scatterCurve * 78;
  const leftEdge = xEdge - bandHalf;
  const leftMid = xMid - bandHalf;
  const rightEdge = xEdge + bandHalf;
  const rightMid = xMid + bandHalf;

  const twilightBandPath =
    bandHalf > 0
      ? `M ${leftEdge.toFixed(1)} ${yTop} Q ${leftMid.toFixed(1)} 0 ${leftEdge.toFixed(1)} ${yBot} ` +
        `L ${rightEdge.toFixed(1)} ${yBot} Q ${rightMid.toFixed(1)} 0 ${rightEdge.toFixed(1)} ${yTop} Z`
      : '';
  const nightRimPath = `M ${leftEdge.toFixed(1)} ${yTop} Q ${leftMid.toFixed(1)} 0 ${leftEdge.toFixed(1)} ${yBot}`;
  const dayRimPath = `M ${rightEdge.toFixed(1)} ${yTop} Q ${rightMid.toFixed(1)} 0 ${rightEdge.toFixed(1)} ${yBot}`;
  const twilightOpacity = (0.09 + scatterCurve * 0.25).toFixed(3);

  // 2) Solar incidence protractor arc (upper-right of optical field)
  const pcx = 166;
  const pcy = -148;
  const pr = 66;
  const maxRad = (75 * Math.PI) / 180;
  const arcTopX = pcx + pr * Math.cos(maxRad);
  const arcTopY = pcy - pr * Math.sin(maxRad);
  const arcBotX = pcx + pr * Math.cos(maxRad);
  const arcBotY = pcy + pr * Math.sin(maxRad);
  const protractorArc = `M ${arcTopX.toFixed(1)} ${arcTopY.toFixed(1)} A ${pr} ${pr} 0 0 1 ${arcBotX.toFixed(1)} ${arcBotY.toFixed(1)}`;

  const sunX = pcx + pr * cosA;
  const sunY = pcy - pr * sinA;
  const horizonX = pcx + pr;
  const sweepFlag = sunAngle.value >= 0 ? 0 : 1;
  const activeArc =
    Math.abs(sunAngle.value) > 0.5
      ? `M ${horizonX.toFixed(1)} ${pcy} A ${pr} ${pr} 0 0 ${sweepFlag} ${sunX.toFixed(1)} ${sunY.toFixed(1)}`
      : '';

  // Ray pointing from sun node through protractor pivot toward lunar terrain
  const rayDirX = -cosA;
  const rayDirY = sinA;
  const rayEndX = pcx + rayDirX * 56;
  const rayEndY = pcy + rayDirY * 56;
  const arrowAngle = (Math.atan2(rayDirY, rayDirX) * 180) / Math.PI;

  const protractorTicks = Array.from({ length: 11 }, (_, idx) => {
    const deg = -75 + idx * 15;
    const tr = (deg * Math.PI) / 180;
    const major = deg % 30 === 0;
    const inner = major ? pr - 6.5 : pr - 3.5;
    return {
      deg,
      x1: (pcx + inner * Math.cos(tr)).toFixed(1),
      y1: (pcy - inner * Math.sin(tr)).toFixed(1),
      x2: (pcx + pr * Math.cos(tr)).toFixed(1),
      y2: (pcy - pr * Math.sin(tr)).toFixed(1),
      major,
    };
  });

  // 3) Compact Photometric Radiance Profile graph (upper-left optical zone)
  const gx0 = -350;
  const gx1 = -164;
  const gw = gx1 - gx0;
  const gyTop = -166;
  const gyBot = -106;
  const gh = gyBot - gyTop;
  const uTerm = clamp(0.5 + deltaPx * 0.52, 0.08, 0.92);
  const termPlotX = gx0 + uTerm * gw;
  const earthshineFloor = 0.08 + (1 - Math.max(0, sinA)) * 0.07;

  const vacuumPts: string[] = [];
  const livePts: string[] = [];
  const liveEdge = 0.02 + scatterCurve * 0.25;
  const vacEdge = 0.02;

  for (let i = 0; i <= 52; i += 1) {
    const u = i / 52;
    const x = gx0 + u * gw;
    const vVac = earthshineFloor + (1 - earthshineFloor) * smoothstep(uTerm - vacEdge, uTerm + vacEdge, u);
    const vLive = earthshineFloor + (1 - earthshineFloor) * smoothstep(uTerm - liveEdge, uTerm + liveEdge, u);
    vacuumPts.push(`${x.toFixed(1)},${(gyBot - vVac * gh).toFixed(1)}`);
    livePts.push(`${x.toFixed(1)},${(gyBot - vLive * gh).toFixed(1)}`);
  }

  const midIntensity = earthshineFloor + (1 - earthshineFloor) * 0.5;
  const termPlotY = gyBot - midIntensity * gh;
  const bandPlotHalf = liveEdge * gw;
  const bandPlotLeft = Math.max(gx0, termPlotX - bandPlotHalf);
  const bandPlotRight = Math.min(gx1, termPlotX + bandPlotHalf);

  return {
    termX,
    xEdge,
    xMid,
    yTop,
    yBot,
    meridianPath,
    bandHalf,
    twilightBandPath,
    nightRimPath,
    dayRimPath,
    twilightOpacity,
    pcx,
    pcy,
    pr,
    protractorArc,
    activeArc,
    sunX,
    sunY,
    rayEndX,
    rayEndY,
    arrowAngle,
    protractorTicks,
    gx0,
    gx1,
    gyTop,
    gyBot,
    termPlotX,
    termPlotY,
    bandPlotLeft,
    bandPlotWidth: Math.max(0, bandPlotRight - bandPlotLeft),
    vacuumCurve: vacuumPts.join(' '),
    liveCurve: livePts.join(' '),
  };
});

const equatorialTicks = [-300, -250, -200, -150, -100, -50, 50, 100, 150, 200];

let frame = 0;
function pause() {
  cancelAnimationFrame(frame);
  sweeping.value = false;
}

function updateSunAngle(event: Event) {
  pause();
  const next = Number((event.target as HTMLInputElement).value);
  emit('update:terminatorParams', { sunAngle: next, scatter: scatter.value });
}

function updateScatter(event: Event) {
  const next = Number((event.target as HTMLInputElement).value);
  emit('update:terminatorParams', { sunAngle: sunAngle.value, scatter: next });
}

function reset() {
  pause();
  emit('update:terminatorParams', {
    sunAngle: sunCtrl.defaultValue,
    scatter: scatterCtrl.defaultValue,
  });
}

function toggleSweep() {
  if (sweeping.value) return pause();
  const inRange = sunAngle.value > SWEEP_MIN + 0.5 && sunAngle.value < SWEEP_MAX - 0.5;
  const startProgress = inRange ? (sunAngle.value - SWEEP_MIN) / (SWEEP_MAX - SWEEP_MIN) : 0;
  // Starting a fresh sweep from default +18° begins at dawn (-68°) so the full sunrise sweeps across the mare.
  const initialProgress = Math.abs(sunAngle.value - sunCtrl.defaultValue) < 0.2 ? 0 : startProgress;
  const startTime = performance.now() - initialProgress * SWEEP_DURATION_MS;
  sweeping.value = true;

  function tick(now: number) {
    const u = clamp((now - startTime) / SWEEP_DURATION_MS, 0, 1);
    const angle = Math.round((SWEEP_MIN + u * (SWEEP_MAX - SWEEP_MIN)) * 10) / 10;
    emit('update:terminatorParams', { sunAngle: angle, scatter: scatter.value });
    if (u < 1) {
      frame = requestAnimationFrame(tick);
    } else {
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
      aria-label="Mare Tranquillitatis terminator photometric overlay"
    >
      <defs>
        <filter id="term-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <linearGradient id="term-twilight-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#2c63b4" stop-opacity="0" />
          <stop offset="28%" stop-color="#3c7bd6" stop-opacity="0.58" />
          <stop offset="52%" stop-color="#ffa156" stop-opacity="0.95" />
          <stop offset="76%" stop-color="#c6f7ff" stop-opacity="0.46" />
          <stop offset="100%" stop-color="#c6f7ff" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="term-vertical-fade-grad" x1="0" y1="-202" x2="0" y2="196" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="black" />
          <stop offset="18%" stop-color="white" />
          <stop offset="82%" stop-color="white" />
          <stop offset="100%" stop-color="black" />
        </linearGradient>
        <mask id="term-vertical-fade" maskUnits="userSpaceOnUse" x="-500" y="-220" width="1000" height="440">
          <rect x="-500" y="-220" width="1000" height="440" fill="url(#term-vertical-fade-grad)" />
        </mask>
        <linearGradient id="term-profile-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#76b2ff" />
          <stop offset="48%" :stop-color="scatter > 0 ? '#ffc07f' : '#abfff4'" />
          <stop offset="100%" stop-color="#c6fff8" />
        </linearGradient>
      </defs>

      <!-- Subtle bowl-crater & equatorial optical reticle -->
      <g fill="none" stroke="#b1fff3" stroke-width=".85" opacity=".36" stroke-dasharray="2 6">
        <ellipse rx="112" ry="80" />
        <ellipse rx="196" ry="140" opacity=".7" />
        <path d="M -345 0 H 248 M 0 -170 V 170" opacity=".62" />
      </g>
      <g stroke="#b1fff3" stroke-width=".8" opacity=".42">
        <line v-for="tx in equatorialTicks" :key="tx" :x1="tx" y1="-4" :x2="tx" y2="4" />
      </g>
      <circle r="3.6" fill="#a4fff9" opacity=".88" />
      <circle r="10.5" fill="none" stroke="#ccfffa" stroke-width=".8" opacity=".48" />

      <!-- Live Rayleigh twilight band expanding around terminator meridian (feathered top & bottom) -->
      <g v-if="optical.bandHalf > 0" mask="url(#term-vertical-fade)">
        <path
          :d="optical.twilightBandPath"
          fill="url(#term-twilight-grad)"
          :opacity="optical.twilightOpacity"
        />
        <path
          :d="optical.nightRimPath"
          fill="none"
          stroke="#7eb8ff"
          stroke-width="1"
          stroke-dasharray="3 6"
          opacity=".56"
        />
        <path
          :d="optical.dayRimPath"
          fill="none"
          stroke="#ffbe82"
          stroke-width="1"
          stroke-dasharray="3 6"
          opacity=".6"
        />
      </g>

      <!-- Live Terminator Boundary Meridian -->
      <g fill="none" mask="url(#term-vertical-fade)">
        <path
          :d="optical.meridianPath"
          :stroke="scatter > 18 ? '#ffd3a0' : '#abfff4'"
          stroke-width="4.6"
          opacity=".46"
          filter="url(#term-glow)"
        />
        <path :d="optical.meridianPath" stroke="#021018" stroke-width="3.2" opacity=".6" />
        <path
          :d="optical.meridianPath"
          stroke="#abfff4"
          stroke-dasharray="6 5"
          stroke-width="1.55"
        />
      </g>

      <!-- Equatorial terminator intersection node & bottom meridian tag (clear of upper widgets across -75°..+75°) -->
      <g :transform="`translate(${optical.xMid.toFixed(1)} 0)`">
        <circle r="10" :fill="scatter > 18 ? '#ffbe7d' : '#bcfff4'" opacity=".65" filter="url(#term-glow)" />
        <circle r="4.2" fill="#f2fffe" stroke="#06252e" stroke-width="1.4" />
      </g>
      <g :transform="`translate(${optical.xEdge.toFixed(1)} ${optical.yBot + 20})`">
        <text class="svg-tag" text-anchor="middle">
          TERMINATOR{{ scatter > 0 ? ` · ±${(twilightDeg / 2).toFixed(1)}°` : '' }}
        </text>
      </g>

      <!-- Solar Incidence Protractor Arc (upper-right optical zone) -->
      <g class="protractor">
        <line
          :x1="optical.pcx - 16"
          :y1="optical.pcy"
          :x2="optical.pcx + optical.pr + 14"
          :y2="optical.pcy"
          stroke="#b1fff3"
          stroke-width=".8"
          stroke-dasharray="2 5"
          opacity=".46"
        />
        <path
          :d="optical.protractorArc"
          fill="none"
          stroke="#b1fff3"
          stroke-width="1"
          opacity=".48"
        />
        <path
          v-if="optical.activeArc"
          :d="optical.activeArc"
          fill="none"
          :stroke="sunAngle >= 0 ? '#abfff4' : '#7cb4ff'"
          stroke-width="2.4"
          opacity=".88"
        />
        <g stroke="#c6fff8">
          <line
            v-for="tk in optical.protractorTicks"
            :key="tk.deg"
            :x1="tk.x1"
            :y1="tk.y1"
            :x2="tk.x2"
            :y2="tk.y2"
            :stroke-width="tk.major ? 1.1 : 0.7"
            :opacity="tk.major ? 0.68 : 0.38"
          />
        </g>
        <!-- Incidence vector ray from sun toward crater -->
        <line
          :x1="optical.sunX"
          :y1="optical.sunY"
          :x2="optical.rayEndX"
          :y2="optical.rayEndY"
          stroke="#021018"
          stroke-width="3.2"
          opacity=".56"
        />
        <line
          :x1="optical.sunX"
          :y1="optical.sunY"
          :x2="optical.rayEndX"
          :y2="optical.rayEndY"
          :stroke="sunAngle >= 0 ? '#d8fffb' : '#96c5ff'"
          stroke-width="1.5"
        />
        <g :transform="`translate(${optical.rayEndX.toFixed(1)} ${optical.rayEndY.toFixed(1)}) rotate(${optical.arrowAngle.toFixed(1)})`">
          <path
            d="M -7 -3.5 L 1 0 L -7 3.5"
            fill="none"
            :stroke="sunAngle >= 0 ? '#d8fffb' : '#96c5ff'"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </g>
        <circle :cx="optical.pcx" :cy="optical.pcy" r="2.6" fill="#abfff4" opacity=".82" />
        <g :transform="`translate(${optical.sunX.toFixed(1)} ${optical.sunY.toFixed(1)})`">
          <circle r="9.5" :fill="sunAngle >= 0 ? '#ffe7b8' : '#80b6ff'" opacity=".75" filter="url(#term-glow)" />
          <circle r="3.8" :fill="sunAngle >= 0 ? '#fffaf0' : '#d2e7ff'" stroke="#06252e" stroke-width="1.2" />
        </g>
        <text :x="optical.pcx - 14" :y="optical.pcy - 92" class="svg-readout">
          SUN {{ sunAngleLabel }}
        </text>
        <text :x="optical.pcx - 14" :y="optical.pcy - 78" class="svg-sub">
          SOLAR INCIDENCE
        </text>
      </g>

      <!-- Compact Photometric Radiance Profile Graph (upper-left optical zone) -->
      <g class="radiance-card">
        <rect
          x="-362"
          y="-196"
          width="210"
          height="112"
          rx="3"
          fill="#050c15eb"
          stroke="#b1fff348"
          stroke-width=".9"
        />
        <text x="-350" y="-179" class="svg-sub">RADIANCE PROFILE</text>
        <text x="-164" y="-179" class="svg-sub svg-es" text-anchor="end">ES {{ earthshinePct }}%</text>

        <!-- Plot gridlines -->
        <g stroke="#b1fff3" stroke-width=".65" opacity=".24" stroke-dasharray="2 4">
          <line :x1="optical.gx0" :y1="optical.gyTop" :x2="optical.gx1" :y2="optical.gyTop" />
          <line :x1="optical.gx0" :y1="(optical.gyTop + optical.gyBot) / 2" :x2="optical.gx1" :y2="(optical.gyTop + optical.gyBot) / 2" />
          <line :x1="optical.gx0" :y1="optical.gyBot" :x2="optical.gx1" :y2="optical.gyBot" />
        </g>

        <!-- Shaded twilight scatter zone inside graph -->
        <rect
          v-if="scatter > 0 && optical.bandPlotWidth > 1"
          :x="optical.bandPlotLeft"
          :y="optical.gyTop"
          :width="optical.bandPlotWidth"
          :height="optical.gyBot - optical.gyTop"
          fill="#ffae68"
          :opacity="(0.07 + scatterNorm * 0.14).toFixed(3)"
        />
        <line
          :x1="optical.termPlotX"
          :y1="optical.gyTop"
          :x2="optical.termPlotX"
          :y2="optical.gyBot"
          stroke="#abfff4"
          stroke-width=".85"
          stroke-dasharray="2 3"
          opacity=".56"
        />

        <!-- Faint dashed vacuum knife-edge reference curve -->
        <polyline
          :points="optical.vacuumCurve"
          fill="none"
          stroke="#bcd8e2"
          stroke-width="1"
          stroke-dasharray="3 3"
          opacity=".48"
        />

        <!-- Live Rayleigh-smoothed radiance curve -->
        <polyline
          :points="optical.liveCurve"
          fill="none"
          stroke="url(#term-profile-grad)"
          stroke-width="4"
          opacity=".42"
          filter="url(#term-glow)"
        />
        <polyline
          :points="optical.liveCurve"
          fill="none"
          stroke="url(#term-profile-grad)"
          stroke-width="1.85"
          stroke-linecap="round"
        />
        <circle
          :cx="optical.termPlotX"
          :cy="optical.termPlotY"
          r="3.2"
          :fill="scatter > 0 ? '#ffd099' : '#e6fffc'"
          stroke="#06252e"
          stroke-width="1.1"
        />

        <text :x="optical.gx0" y="-92" class="svg-axis">NIGHT · EARTHSHINE</text>
        <text :x="optical.gx1" y="-92" class="svg-axis" text-anchor="end">SUNLIT</text>
      </g>
    </svg>

    <header>
      <small>{{ lab.displayCode }}　/　{{ lab.craterName.toUpperCase() }}　 ·　{{ lab.coordDisplay }}</small>
      <h1>{{ lab.title }}</h1>
      <button
        type="button"
        class="notes-toggle"
        aria-controls="terminator-notes"
        :aria-expanded="notes"
        @click="notes = !notes"
      >
        {{ notes ? '−' : '＋' }}　Field Notes
      </button>
      <aside v-if="notes" id="terminator-notes" class="notes">
        <small>{{ lab.fieldNotesLabel }}</small>
        <p v-for="line in lab.notes" :key="line">{{ line }}</p>
        <code>smoothstep(edge)　·　θ = {{ sunAngleLabel }}　·　σ = {{ Math.round(scatter) }}%</code>
      </aside>
    </header>

    <div class="instrument">
      <div class="instrument-inner">
        <small><i /> Parameters</small>
        <label>
          Sun Elevation <output>{{ sunAngleLabel }}</output>
          <input
            type="range"
            :value="sunAngle"
            :min="sunCtrl.min"
            :max="sunCtrl.max"
            :step="sunCtrl.step"
            :style="{ '--fill': sunFill }"
            aria-label="Sun Elevation"
            @input="updateSunAngle"
          />
        </label>
        <label>
          Atmosphere <output>{{ Math.round(scatter) }}%</output>
          <input
            type="range"
            :value="scatter"
            :min="scatterCtrl.min"
            :max="scatterCtrl.max"
            :step="scatterCtrl.step"
            :style="{ '--fill': scatterFill }"
            aria-label="Atmosphere"
            @input="updateScatter"
          />
        </label>
        <div class="angle twilight-row">
          <span>Twilight Band</span>
          <output>{{ twilightReadout }}</output>
        </div>
        <div class="buttons">
          <button type="button" class="run" @click="toggleSweep">
            {{ sweeping ? 'Ⅱ　Pause' : '▷　Sweep Dawn' }}
          </button>
          <button type="button" aria-label="Reset terminator parameters" @click="reset">↺</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.svg-tag {
  fill: #d6fff9;
  font: 10.5px var(--mono);
  letter-spacing: 1.8px;
  text-transform: uppercase;
  filter: drop-shadow(0 1px 4px #02080f);
}

.svg-readout {
  fill: #eef6ff;
  font: 12.5px var(--mono);
  letter-spacing: 1.4px;
  font-variant-numeric: tabular-nums;
  filter: drop-shadow(0 1px 4px #02080f);
}

.svg-sub {
  fill: #b8f2f0;
  font: 9.5px var(--mono);
  letter-spacing: 1.5px;
  opacity: 0.85;
}

.svg-es {
  fill: #98c7ff;
}

.svg-axis {
  fill: #9ec5cc;
  font: 8.8px var(--mono);
  letter-spacing: 1.2px;
  opacity: 0.86;
}

.instrument .angle.twilight-row {
  font-size: clamp(11px, 0.92vw, 12px);
  white-space: nowrap;
}
</style>
