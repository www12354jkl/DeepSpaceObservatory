<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { WORLDS } from '@/config/worlds';
import {
  getLunarLab,
  isLunarLabId,
  LUNAR_LAB_PATH,
  LUNAR_LABS,
  lunarLabHashPath,
  type LunarLabId,
} from '@/data/lunarLabs';
import { useOrbitalView } from '@/composables/useOrbitalView';

const props = defineProps<{ detail?: boolean; slug?: string | null }>();
const route = useRoute();
const router = useRouter();
const { closeDetail } = useOrbitalView();

const activeLabId = ref<LunarLabId>('terminator');

watch(
  () => [props.detail, route.hash] as const,
  ([detail, hash]) => {
    if (!detail) return;
    const raw = hash.replace(/^#/, '');
    if (isLunarLabId(raw)) {
      activeLabId.value = raw;
    }
  },
  { immediate: true },
);

const activeLab = computed(() => getLunarLab(activeLabId.value));

function selectLab(id: LunarLabId) {
  activeLabId.value = id;
  if (props.detail && route.hash !== `#${id}`) {
    void router.replace({ path: LUNAR_LAB_PATH, hash: `#${id}` });
  }
}

// Lightweight interactive placeholder parameter state per lab
const params = reactive<Record<string, number>>({
  sunAngle: 18,
  scatter: 16,
  periapsis: 540,
  velocity: 1.45,
  lift: 0.9,
  progress: 46,
});

function resetActiveParams() {
  for (const ctrl of activeLab.value.controls) {
    params[ctrl.key] = ctrl.defaultValue;
  }
}

function formatControlValue(key: string, unit: string): string {
  const val = params[key] ?? 0;
  if (key === 'sunAngle') return `${val > 0 ? '+' : ''}${val}${unit}`;
  if (key === 'velocity' || key === 'lift') return `${val.toFixed(2)}${unit}`;
  return `${Math.round(val)}${unit}`;
}

// 1) Terminator Shader Lab lightweight SVG preview geometry
const terminatorPreview = computed(() => {
  const angleDeg = params.sunAngle;
  const scatterPct = params.scatter;
  const rad = (angleDeg * Math.PI) / 180;
  const r = 46;
  const cx = 112;
  const cy = 78;
  const rx = Math.max(1.2, Math.abs(Math.sin(rad)) * r);
  const sweepInner = angleDeg >= 0 ? 1 : 0;
  const litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} A ${rx.toFixed(1)} ${r} 0 0 ${sweepInner} ${cx} ${cy - r} Z`;
  const termX = cx - Math.sin(rad) * r;
  const blurWidth = 1.6 + (scatterPct / 100) * 14;
  // Intensity profile curve along equator (right side graph)
  const pts: string[] = [];
  const k = 14 - (scatterPct / 100) * 10.5;
  const shift = -Math.sin(rad) * 0.45;
  for (let i = 0; i <= 24; i += 1) {
    const u = i / 24;
    const x = 198 + u * 136;
    const s = 1 / (1 + Math.exp(-k * (u - (0.5 + shift))));
    const y = 112 - s * 68;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  const rayStartX = cx + Math.cos(rad) * 74;
  const rayStartY = cy - Math.sin(rad) * 34;
  return {
    cx,
    cy,
    r,
    litPath,
    termX,
    blurWidth,
    profilePoints: pts.join(' '),
    rayStartX,
    rayStartY,
    readout: `SUN ${angleDeg > 0 ? '+' : ''}${angleDeg}° · EDGE ${scatterPct}%`,
  };
});

// 2) Gravity Slingshot Sandbox lightweight SVG preview geometry
const slingshotPreview = computed(() => {
  const periapsis = params.periapsis;
  const vInf = params.velocity;
  const muLuna = 4902.8; // km^3 / s^2
  const rPeri = 1737.4 + periapsis;
  const eccentricity = 1 + (rPeri * vInf * vInf) / muLuna;
  const turnRad = 2 * Math.asin(1 / Math.max(eccentricity, 1.04));
  const turnDeg = (turnRad * 180) / Math.PI;
  const deltaV = 2 * vInf * Math.sin(turnRad / 2);

  // Map periapsis to visual closest approach around moon at (196, 82)
  const mx = 196;
  const my = 84;
  const closest = 26 + ((periapsis - 180) / 1620) * 36;
  const pX = mx;
  const pY = my - closest;
  const outAngle = Math.min(1.18, Math.max(0.18, turnRad * 0.92));
  const endX = pX + Math.cos(outAngle) * 132;
  const endY = pY + Math.sin(outAngle) * 110;
  const path = `M 38 ${pY + 24} Q ${mx - 22} ${pY - 12} ${pX} ${pY} Q ${mx + 34} ${pY + 8} ${endX.toFixed(1)} ${endY.toFixed(1)}`;
  return {
    mx,
    my,
    pX,
    pY,
    endX,
    endY,
    path,
    readout: `TURN ${turnDeg.toFixed(1)}° · Δv ${deltaV.toFixed(2)} KM/S`,
  };
});

// 3) Orbital Bezier Flight lightweight SVG preview geometry
const bezierPreview = computed(() => {
  const lift = params.lift;
  const t = params.progress / 100;
  const p0 = { x: 46, y: 112 };
  const p3 = { x: 314, y: 54 };
  const p1 = { x: 122, y: 112 - lift * 66 };
  const p2 = { x: 236, y: 54 - lift * 38 };

  const mt = 1 - t;
  const bx =
    mt * mt * mt * p0.x +
    3 * mt * mt * t * p1.x +
    3 * mt * t * t * p2.x +
    t * t * t * p3.x;
  const by =
    mt * mt * mt * p0.y +
    3 * mt * mt * t * p1.y +
    3 * mt * t * t * p2.y +
    t * t * t * p3.y;

  const rollDeg = 3.2 * Math.sin(Math.PI * t) * lift;
  const path = `M ${p0.x} ${p0.y} C ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} ${p3.x} ${p3.y}`;
  return {
    p0,
    p1,
    p2,
    p3,
    bx,
    by,
    path,
    readout: `u = ${t.toFixed(2)} · ROLL +${rollDeg.toFixed(1)}°`,
  };
});

const stageReadout = computed(() => {
  if (activeLabId.value === 'terminator') return terminatorPreview.value.readout;
  if (activeLabId.value === 'slingshot') return slingshotPreview.value.readout;
  return bezierPreview.value.readout;
});
</script>

<template>
  <section v-if="!detail" class="luna-cover">
    <h1>{{ WORLDS.moon.heading }}</h1>
    <p class="subtitle">{{ WORLDS.moon.intro }}</p>
    <p class="cover-note">
      Three near-side crater stations for shader notes, orbital mechanics sketches, and live experiments.
    </p>

    <div class="cover-actions">
      <RouterLink class="enter-lab-cta" :to="LUNAR_LAB_PATH">
        <span>Enter Lab</span>
        <span class="cta-arrow" aria-hidden="true">→</span>
      </RouterLink>
      <span class="cover-hint">Click a crater beacon or drag Moon</span>
    </div>

    <ul class="mobile-stations" aria-label="Lunar crater stations">
      <li v-for="lab in LUNAR_LABS" :key="lab.id">
        <RouterLink :to="lunarLabHashPath(lab.id)" class="mobile-station-link">
          <span class="station-code">{{ lab.code }}</span>
          <span class="station-title">{{ lab.title }}</span>
          <span class="station-crater">{{ lab.craterName }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>

  <article v-else class="lab-chamber" aria-labelledby="luna-lab-title">
    <div class="chamber-glass">
      <header class="chamber-top">
        <button type="button" class="back-orbit-btn" @click="closeDetail">
          <span>← Orbit</span>
          <kbd>Esc</kbd>
        </button>
        <div class="station-telemetry">
          <span class="station-dot" aria-hidden="true" />
          <span>{{ activeLab.coordLabel }} · {{ activeLab.craterName.toUpperCase() }}</span>
        </div>
      </header>

      <nav class="station-tabs" aria-label="Lunar Lab stations">
        <button
          v-for="lab in LUNAR_LABS"
          :key="lab.id"
          type="button"
          class="station-tab"
          :class="{ 'is-active': lab.id === activeLabId }"
          :aria-pressed="lab.id === activeLabId"
          @click="selectLab(lab.id)"
        >
          <span class="tab-code">{{ lab.code }}</span>
          <span class="tab-name">{{ lab.tabLabel }}</span>
        </button>
      </nav>

      <section class="chamber-heading">
        <div class="heading-meta">
          <span class="category-chip">{{ activeLab.category }}</span>
          <span class="proto-chip">PROTOTYPE PLACEHOLDER</span>
        </div>
        <h1 id="luna-lab-title">{{ activeLab.title }}</h1>
        <p class="cn-subtitle">{{ activeLab.subtitle }}</p>
        <p class="lab-summary">{{ activeLab.summary }}</p>
      </section>

      <section class="sandbox-card" aria-label="Interactive prototype preview">
        <div class="sandbox-bar">
          <span class="sandbox-label">LIVE SKETCH</span>
          <span class="sandbox-readout">{{ stageReadout }}</span>
          <button type="button" class="sandbox-reset" @click="resetActiveParams">Reset</button>
        </div>

        <div class="sandbox-viewport">
          <!-- Module 1: Terminator Shader Sketch -->
          <svg
            v-if="activeLabId === 'terminator'"
            class="sandbox-svg"
            viewBox="0 0 360 156"
            role="img"
            aria-label="Lunar terminator lighting preview"
          >
            <defs>
              <filter id="luna-term-blur" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur :stdDeviation="(terminatorPreview.blurWidth * 0.45).toFixed(2)" />
              </filter>
              <clipPath id="luna-disc-clip">
                <circle :cx="terminatorPreview.cx" :cy="terminatorPreview.cy" :r="terminatorPreview.r" />
              </clipPath>
            </defs>
            <g class="grid-lines">
              <line x1="20" y1="78" x2="342" y2="78" />
              <line x1="112" y1="16" x2="112" y2="140" />
              <line x1="198" y1="44" x2="334" y2="44" />
              <line x1="198" y1="112" x2="334" y2="112" />
            </g>
            <!-- Sun vector -->
            <line
              :x1="terminatorPreview.rayStartX"
              :y1="terminatorPreview.rayStartY"
              :x2="terminatorPreview.cx + 12"
              :y2="terminatorPreview.cy"
              stroke="rgba(220, 232, 248, 0.42)"
              stroke-dasharray="3 3"
              stroke-width="1"
            />
            <!-- Base night hemisphere with Earthshine -->
            <circle
              :cx="terminatorPreview.cx"
              :cy="terminatorPreview.cy"
              :r="terminatorPreview.r"
              fill="#111a2b"
              stroke="rgba(217, 228, 242, 0.34)"
              stroke-width="1"
            />
            <!-- Lit hemisphere -->
            <g clip-path="url(#luna-disc-clip)">
              <path
                :d="terminatorPreview.litPath"
                fill="#dbe6f5"
                filter="url(#luna-term-blur)"
              />
            </g>
            <!-- Crisp outer rim -->
            <circle
              :cx="terminatorPreview.cx"
              :cy="terminatorPreview.cy"
              :r="terminatorPreview.r"
              fill="none"
              stroke="rgba(217, 228, 242, 0.48)"
              stroke-width="1"
            />
            <!-- Photometric response profile -->
            <text x="198" y="34" class="svg-caption">RADIANCE PROFILE</text>
            <polyline
              :points="terminatorPreview.profilePoints"
              fill="none"
              stroke="#d9e4f2"
              stroke-width="1.6"
              stroke-linecap="round"
            />
            <text x="198" y="128" class="svg-axis">NIGHT</text>
            <text x="308" y="128" class="svg-axis">SUNLIT</text>
          </svg>

          <!-- Module 2: Gravity Slingshot Sketch -->
          <svg
            v-else-if="activeLabId === 'slingshot'"
            class="sandbox-svg"
            viewBox="0 0 360 156"
            role="img"
            aria-label="Cislunar gravity slingshot trajectory preview"
          >
            <g class="grid-lines">
              <circle :cx="slingshotPreview.mx" :cy="slingshotPreview.my" r="34" fill="none" stroke-dasharray="2 4" />
              <circle :cx="slingshotPreview.mx" :cy="slingshotPreview.my" r="56" fill="none" stroke-dasharray="2 5" />
              <circle :cx="slingshotPreview.mx" :cy="slingshotPreview.my" r="78" fill="none" stroke-dasharray="2 6" />
            </g>
            <!-- Lunar body -->
            <circle
              :cx="slingshotPreview.mx"
              :cy="slingshotPreview.my"
              r="14"
              fill="#273449"
              stroke="#d9e4f2"
              stroke-width="1.2"
            />
            <text :x="slingshotPreview.mx - 14" :y="slingshotPreview.my + 29" class="svg-axis">LUNA</text>
            <!-- Deflected slingshot trajectory -->
            <path
              :d="slingshotPreview.path"
              fill="none"
              stroke="#d9e4f2"
              stroke-width="1.7"
              stroke-linecap="round"
            />
            <!-- Periapsis marker -->
            <line
              :x1="slingshotPreview.mx"
              :y1="slingshotPreview.my"
              :x2="slingshotPreview.pX"
              :y2="slingshotPreview.pY"
              stroke="rgba(168, 217, 255, 0.45)"
              stroke-dasharray="2 2"
            />
            <circle :cx="slingshotPreview.pX" :cy="slingshotPreview.pY" r="3.4" fill="#a8d9ff" />
            <circle :cx="slingshotPreview.endX" :cy="slingshotPreview.endY" r="2.8" fill="#f1f6ff" />
            <text x="26" y="24" class="svg-caption">HYPERBOLIC FLYBY DEFLECTION</text>
            <text x="36" y="138" class="svg-axis">APPROACH</text>
            <text x="278" y="138" class="svg-axis">EXIT VECTOR</text>
          </svg>

          <!-- Module 3: Orbital Bezier Flight Sketch -->
          <svg
            v-else
            class="sandbox-svg"
            viewBox="0 0 360 156"
            role="img"
            aria-label="Cubic Bezier orbital camera spline preview"
          >
            <g class="grid-lines">
              <line x1="24" y1="112" x2="336" y2="112" />
              <line x1="24" y1="54" x2="336" y2="54" />
            </g>
            <!-- Control handle tangents -->
            <line
              :x1="bezierPreview.p0.x"
              :y1="bezierPreview.p0.y"
              :x2="bezierPreview.p1.x"
              :y2="bezierPreview.p1.y"
              stroke="rgba(168, 217, 255, 0.34)"
              stroke-dasharray="3 3"
            />
            <line
              :x1="bezierPreview.p3.x"
              :y1="bezierPreview.p3.y"
              :x2="bezierPreview.p2.x"
              :y2="bezierPreview.p2.y"
              stroke="rgba(255, 184, 150, 0.36)"
              stroke-dasharray="3 3"
            />
            <circle :cx="bezierPreview.p1.x" :cy="bezierPreview.p1.y" r="2.8" fill="rgba(168, 217, 255, 0.72)" />
            <circle :cx="bezierPreview.p2.x" :cy="bezierPreview.p2.y" r="2.8" fill="rgba(255, 184, 150, 0.78)" />
            <!-- Cubic spline -->
            <path
              :d="bezierPreview.path"
              fill="none"
              stroke="#d9e4f2"
              stroke-width="1.8"
              stroke-linecap="round"
            />
            <!-- Endpoints -->
            <circle :cx="bezierPreview.p0.x" :cy="bezierPreview.p0.y" r="6" fill="#29619b" stroke="#a8d9ff" stroke-width="1.2" />
            <circle :cx="bezierPreview.p3.x" :cy="bezierPreview.p3.y" r="5" fill="#9a4b38" stroke="#ffc0a7" stroke-width="1.2" />
            <!-- Active camera probe -->
            <circle :cx="bezierPreview.bx" :cy="bezierPreview.by" r="4.2" fill="#f4f8ff" />
            <circle :cx="bezierPreview.bx" :cy="bezierPreview.by" r="9" fill="none" stroke="rgba(217, 228, 242, 0.4)" />
            <text x="28" y="134" class="svg-axis">EARTH</text>
            <text x="298" y="76" class="svg-axis">MARS</text>
            <text x="24" y="24" class="svg-caption">CUBIC CAMERA SPLINE</text>
          </svg>
        </div>

        <div class="sandbox-controls">
          <label
            v-for="ctrl in activeLab.controls"
            :key="ctrl.key"
            class="control-field"
          >
            <span class="control-head">
              <span>{{ ctrl.label }}</span>
              <span class="control-val">{{ formatControlValue(ctrl.key, ctrl.unit) }}</span>
            </span>
            <input
              v-model.number="params[ctrl.key]"
              class="control-slider"
              type="range"
              :min="ctrl.min"
              :max="ctrl.max"
              :step="ctrl.step"
            />
          </label>
        </div>

        <p class="sandbox-footnote">
          Lightweight interactive placeholder · full dedicated lab module planned.
        </p>
      </section>

      <section class="field-notes" aria-label="Field essay notes">
        <h2>Field Notes</h2>
        <p v-for="paragraph in activeLab.notes" :key="paragraph">{{ paragraph }}</p>
      </section>

      <section class="code-card" aria-label="Core formula snippet">
        <div class="code-header">
          <span>CORE EXCERPT</span>
          <span>{{ activeLab.snippetLang.toUpperCase() }}</span>
        </div>
        <pre><code>{{ activeLab.snippet }}</code></pre>
      </section>
    </div>
  </article>
</template>

<style scoped>
/* ===== Cover View (/moon) ===== */
.luna-cover h1 {
  margin: 0;
  font: 400 clamp(44px, 5.6vw, 80px)/1.03 var(--font-display);
  letter-spacing: 0.015em;
  text-wrap: balance;
}

.luna-cover .subtitle {
  margin: 16px 0 10px;
  max-width: 34ch;
  font: italic 17px/1.62 var(--font-ui);
  color: #dce6f4;
}

.luna-cover .cover-note {
  margin: 0;
  max-width: 38ch;
  font: 400 15px/1.68 var(--font-ui);
  color: var(--text-muted);
}

.cover-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px 18px;
  margin-top: 26px;
}

.enter-lab-cta {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 0 22px;
  border-radius: 999px;
  border: 1px solid rgba(217, 228, 242, 0.34);
  background: linear-gradient(155deg, rgba(217, 228, 242, 0.14), rgba(14, 21, 35, 0.58));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: #f1f6ff;
  font: 400 15px/1 var(--font-ui);
  letter-spacing: 0.04em;
  text-decoration: none;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.22),
    0 8px 24px rgba(2, 6, 14, 0.42);
  transition: border-color 200ms ease, background-color 200ms ease, transform 200ms ease, box-shadow 200ms ease;
}

.enter-lab-cta:hover,
.enter-lab-cta:focus-visible {
  border-color: rgba(217, 228, 242, 0.72);
  background: linear-gradient(155deg, rgba(217, 228, 242, 0.22), rgba(20, 30, 48, 0.7));
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 0 22px rgba(217, 228, 242, 0.2),
    0 10px 26px rgba(2, 6, 14, 0.52);
  transform: translateY(-1px);
}

.cta-arrow {
  transition: transform 200ms ease;
}

.enter-lab-cta:hover .cta-arrow {
  transform: translateX(3px);
}

.cover-hint {
  font: italic 13px/1.4 var(--font-ui);
  color: var(--text-subtle);
  letter-spacing: 0.025em;
}

.mobile-stations {
  display: none;
  list-style: none;
  margin: 18px 0 0;
  padding: 0;
  gap: 8px;
}

.mobile-station-link {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: baseline;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid rgba(217, 228, 242, 0.16);
  background: rgba(11, 17, 28, 0.62);
  text-decoration: none;
  color: var(--text-primary);
}

.station-code {
  font: 11px/1 var(--mono);
  color: var(--accent);
  opacity: 0.85;
}

.station-title {
  font: 500 13.5px/1.3 var(--font-ui);
}

.station-crater {
  font: italic 11.5px/1.2 var(--font-ui);
  color: var(--text-subtle);
}

/* ===== Detail View: Cool Silver Optical Glass Lab Chamber (/moon/lab) ===== */
.lab-chamber {
  max-width: 720px;
  padding: 0 0 36px;
}

.chamber-glass {
  position: relative;
  display: grid;
  gap: 18px;
  padding: clamp(18px, 2.5vw, 28px);
  border-radius: 16px;
  border: 1px solid rgba(217, 228, 242, 0.17);
  background: linear-gradient(156deg, rgba(16, 22, 34, 0.72), rgba(8, 12, 22, 0.86));
  backdrop-filter: blur(18px) saturate(1.16);
  -webkit-backdrop-filter: blur(18px) saturate(1.16);
  box-shadow:
    inset 0 1px 0 rgba(240, 247, 255, 0.16),
    inset 1px 0 0 rgba(217, 228, 242, 0.08),
    0 24px 60px rgba(2, 5, 12, 0.58);
  color: #d6e0ee;
}

.chamber-glass::before {
  content: '';
  position: absolute;
  inset: 0 18px auto;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(232, 241, 255, 0.42) 34%, rgba(168, 217, 255, 0.24) 68%, transparent);
  pointer-events: none;
}

@media (prefers-reduced-motion: no-preference) {
  :global(.orbit-detail-enter-active) .chamber-glass {
    animation: chamber-enter 440ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  :global(.orbit-detail-leave-active) .chamber-glass {
    animation: chamber-leave 300ms ease-in both;
  }
}

@keyframes chamber-enter {
  from {
    opacity: 0;
    transform: translate3d(24px, 0, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@keyframes chamber-leave {
  from {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
  to {
    opacity: 0;
    transform: translate3d(20px, 0, 0);
  }
}

.chamber-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

.back-orbit-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(217, 228, 242, 0.2);
  background: rgba(10, 16, 26, 0.56);
  color: var(--accent);
  font: 400 13px/1.2 var(--font-ui);
  letter-spacing: 0.03em;
  transition: border-color 180ms ease, color 180ms ease, background-color 180ms ease;
}

.back-orbit-btn kbd {
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid rgba(217, 228, 242, 0.22);
  font: 10px/1.3 var(--mono);
  color: var(--text-subtle);
}

.back-orbit-btn:hover {
  border-color: rgba(217, 228, 242, 0.55);
  background: rgba(217, 228, 242, 0.1);
  color: #fff;
}

.station-telemetry {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font: 11px/1.2 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.1em;
  color: var(--text-muted);
}

.station-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 8px rgba(217, 228, 242, 0.72);
}

.station-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.station-tab {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid rgba(217, 228, 242, 0.12);
  background: rgba(8, 13, 22, 0.45);
  color: var(--text-muted);
  text-align: left;
  transition: border-color 180ms ease, background-color 180ms ease, color 180ms ease;
}

.station-tab:hover {
  border-color: rgba(217, 228, 242, 0.3);
  color: #eef5ff;
}

.station-tab.is-active {
  border-color: rgba(217, 228, 242, 0.46);
  background: linear-gradient(155deg, rgba(217, 228, 242, 0.14), rgba(16, 24, 38, 0.72));
  color: #f4f8ff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
}

.tab-code {
  font: 10px/1.1 var(--mono);
  letter-spacing: 0.1em;
  color: var(--accent);
  opacity: 0.78;
}

.tab-name {
  font: 500 13px/1.25 var(--font-ui);
}

.chamber-heading {
  display: grid;
  gap: 6px;
}

.heading-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.category-chip,
.proto-chip {
  padding: 2px 8px;
  border-radius: 999px;
  font: 10px/1.4 var(--mono);
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.category-chip {
  border: 1px solid rgba(217, 228, 242, 0.24);
  color: var(--accent);
  background: rgba(217, 228, 242, 0.08);
}

.proto-chip {
  border: 1px solid rgba(154, 168, 186, 0.22);
  color: var(--text-subtle);
}

.chamber-heading h1 {
  margin: 2px 0 0;
  font: 400 clamp(30px, 3.6vw, 46px)/1.06 var(--font-display);
  color: var(--text-primary);
  letter-spacing: 0.015em;
}

.cn-subtitle {
  margin: 0;
  font: 400 15px/1.4 var(--font-article);
  color: var(--accent);
  opacity: 0.9;
}

.lab-summary {
  margin: 2px 0 0;
  font: italic 14.5px/1.55 var(--font-ui);
  color: var(--text-muted);
}

/* Lightweight Interactive Prototype Card */
.sandbox-card {
  display: grid;
  gap: 12px;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid rgba(217, 228, 242, 0.14);
  background: rgba(5, 9, 17, 0.66);
}

.sandbox-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: 10.5px/1.2 var(--mono);
  letter-spacing: 0.1em;
}

.sandbox-label {
  color: var(--text-subtle);
}

.sandbox-readout {
  margin-inline-start: auto;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.sandbox-reset {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(217, 228, 242, 0.2);
  color: var(--text-muted);
  font: 11px/1.2 var(--font-ui);
}

.sandbox-reset:hover {
  border-color: var(--accent);
  color: #fff;
}

.sandbox-viewport {
  border-radius: 9px;
  border: 1px solid rgba(217, 228, 242, 0.1);
  background: radial-gradient(ellipse at 50% 45%, rgba(26, 38, 58, 0.44), rgba(5, 9, 16, 0.92));
  overflow: hidden;
}

.sandbox-svg {
  display: block;
  width: 100%;
  height: 156px;
}

.grid-lines line,
.grid-lines circle {
  stroke: rgba(217, 228, 242, 0.11);
  stroke-width: 0.8;
}

.svg-caption {
  fill: rgba(217, 228, 242, 0.62);
  font: 8.5px var(--mono);
  letter-spacing: 0.12em;
}

.svg-axis {
  fill: rgba(154, 168, 186, 0.72);
  font: 8px var(--mono);
  letter-spacing: 0.1em;
}

.sandbox-controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.control-field {
  display: grid;
  gap: 5px;
}

.control-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: 12.5px/1.2 var(--font-ui);
  color: var(--text-muted);
}

.control-val {
  font: 11.5px/1.2 var(--mono);
  font-variant-numeric: tabular-nums;
  color: var(--accent);
}

.control-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 18px;
  margin: 0;
  background: transparent;
  cursor: ew-resize;
}

.control-slider::-webkit-slider-runnable-track {
  height: 1.5px;
  background: linear-gradient(90deg, rgba(130, 152, 184, 0.35), rgba(217, 228, 242, 0.75));
}

.control-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 10px;
  height: 10px;
  margin-top: -4.25px;
  border-radius: 50%;
  border: 1px solid #f4f8ff;
  background: #d9e4f2;
  box-shadow: 0 0 8px rgba(217, 228, 242, 0.62);
}

.control-slider::-moz-range-track {
  height: 1.5px;
  background: linear-gradient(90deg, rgba(130, 152, 184, 0.35), rgba(217, 228, 242, 0.75));
}

.control-slider::-moz-range-thumb {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1px solid #f4f8ff;
  background: #d9e4f2;
  box-shadow: 0 0 8px rgba(217, 228, 242, 0.62);
}

.sandbox-footnote {
  margin: 0;
  font: italic 12px/1.4 var(--font-ui);
  color: var(--text-subtle);
}

.field-notes {
  display: grid;
  gap: 8px;
}

.field-notes h2 {
  margin: 0;
  font: 500 12px/1.2 var(--mono);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--accent);
  opacity: 0.85;
}

.field-notes p {
  margin: 0;
  font: 400 14.5px/1.75 var(--font-article);
  color: #d0dce9;
}

.code-card {
  border-radius: 10px;
  border: 1px solid rgba(217, 228, 242, 0.12);
  background: rgba(4, 7, 14, 0.74);
  overflow: hidden;
}

.code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 12px;
  border-bottom: 1px solid rgba(217, 228, 242, 0.08);
  font: 10px/1.2 var(--mono);
  letter-spacing: 0.12em;
  color: var(--text-subtle);
}

.code-card pre {
  margin: 0;
  padding: 12px;
  overflow-x: auto;
  font: 12px/1.55 var(--mono);
  color: #c9d9ee;
}

@media (max-width: 760px) {
  .luna-cover .subtitle {
    margin: 10px 0 6px;
    font-size: 15.5px;
    line-height: 1.5;
  }

  .luna-cover .cover-note {
    display: none;
  }

  .cover-actions {
    margin-top: 14px;
  }

  .cover-hint {
    display: none;
  }

  .mobile-stations {
    display: grid;
    margin-top: 12px;
    gap: 6px;
  }

  .mobile-station-link {
    padding: 7px 11px;
  }

  .chamber-glass {
    padding: 16px;
    border-radius: 14px;
  }

  .station-tabs {
    grid-template-columns: 1fr;
  }

  .sandbox-controls {
    grid-template-columns: 1fr;
  }

  .station-telemetry {
    font-size: 10px;
  }
}
</style>
