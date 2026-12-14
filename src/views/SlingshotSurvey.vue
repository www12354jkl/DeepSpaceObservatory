<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { getLunarLab, lunarLabHashPath } from '@/data/lunarLabs';
import { useOrbitalView } from '@/composables/useOrbitalView';

const props = defineProps<{ zoom: number }>();
const { closeDetail } = useOrbitalView();
const lab = getLunarLab('slingshot');
const [height, speed] = lab.controls;
const altitude = ref(height.defaultValue);
const velocity = ref(speed.defaultValue);
const notes = ref(false);
const elapsed = ref(0);
const running = ref(false);
const clamp01 = (t: number) => Math.max(0, Math.min(t, 1));
const reveal = computed(() => clamp01((props.zoom - .71) / .29));
const lock = computed(() => clamp01((props.zoom - .09) * 5) * clamp01((.84 - props.zoom) * 7));

// Two-body flyby in the Moon's frame. Solve the hyperbolic Kepler
// equation at evenly spaced times, so the tracer speeds up at periapsis.
const orbit = computed(() => {
  const a = 4902.8 / velocity.value ** 2;
  const e = 1 + (1737.4 + altitude.value) / a;
  const b = Math.sqrt(e * e - 1);
  const unit = a * .045;
  const limit = Math.asinh(348 / (b * unit));
  const maxTime = e * Math.sinh(limit) - limit;
  const points = Array.from({ length: 241 }, (_, i) => {
    const m = (i / 120 - 1) * maxTime;
    let h = Math.asinh(m / e);
    for (let j = 0; j < 7; j++) h -= (e * Math.sinh(h) - h - m) / (e * Math.cosh(h) - 1);
    const x = b * Math.sinh(h) * unit;
    const y = (Math.cosh(h) - e) * unit;
    return { x: x * Math.cos(.24) + y * Math.sin(.24), y: y * Math.cos(.24) - x * Math.sin(.24) };
  });
  // Preserve shape even for the slowest, most strongly deflected pass.
  const fit = Math.min(1, 215 / Math.max(1, ...points.map(p => p.y)));
  for (const p of points) { p.x *= fit; p.y *= fit; }
  return { points, turn: (360 / Math.PI * Math.asin(1 / e)).toFixed(1) };
});
const coordinates = computed(() => orbit.value.points.map(p => p.x.toFixed(2) + ',' + p.y.toFixed(2)));
const path = computed(() => coordinates.value.join(' '));
const tracer = computed(() => {
  const t = elapsed.value * 240;
  const i = Math.min(239, Math.floor(t));
  const p = orbit.value.points[i], q = orbit.value.points[i + 1];
  return { x: p.x + (q.x - p.x) * (t - i), y: p.y + (q.y - p.y) * (t - i) };
});
const trail = computed(() => {
  if (!elapsed.value) return '';
  const head = tracer.value;
  return coordinates.value.slice(0, Math.floor(elapsed.value * 240) + 1).join(' ') + ' ' + head.x + ',' + head.y;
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
watch([velocity, altitude], () => { pause(); elapsed.value = 0; });
onBeforeUnmount(pause);
</script>

<template>
  <section class="survey-ui" aria-label="Copernicus lunar survey" :style="{ '--reveal': reveal }">
    <div class="shade" :style="{ opacity: Math.min(1, zoom * 2) }" />
    <button class="return" :style="{opacity: clamp01(zoom * 5)}" @click="closeDetail">←　Return to Orbit <kbd>Esc</kbd></button>
    <div class="lock" :style="{ opacity: lock, transform: 'translate(-50%,-50%) scale(' + (.72 + zoom * .65) + ')' }">
      <i /> <b>＋</b>
      <span>STN–02　/　COPERNICUS<br />9.6° N　20.1° W</span>
    </div>
    <div class="target" :style="{ opacity: lock }"><small>Target locked</small>Copernicus</div>
    <div class="readout" :style="{opacity: clamp01(zoom * 5)}">{{ (1 + 7 * zoom ** 2).toFixed(1) }}× <i /></div>
    <div class="experiment" :inert="zoom < .99">
      <svg viewBox="-500 -400 1000 800" class="trajectory" aria-label="Simulated lunar flyby">
        <defs>
          <filter id="trace-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>
        <g fill="none" stroke="#b1fff3" stroke-width=".9" opacity=".52" stroke-dasharray="2 6">
          <ellipse v-for="r in [78,142,213]" :key="r" :rx="r" :ry="r*.63" />
          <path d="M -240 0 H240 M0 -160 V160" opacity=".6" />
        </g>
        <circle r="5" fill="#a4fff9" />
        <circle r="13" fill="none" stroke="#ccfffa" stroke-width=".8" opacity=".6" />
        <g fill="none" stroke="#abfff4">
          <polyline :points="path" stroke-width="5" opacity=".53" filter="url(#trace-glow)" />
          <polyline :points="path" stroke="#021018" stroke-width="3.5" opacity=".62" />
          <polyline :points="path" stroke-dasharray="6 5" stroke-width="1.65" />
          <polyline v-if="trail" :points="trail" stroke-width="2" />
          <circle v-for="i in [0,82,158,240]" :key="i" :cx="orbit.points[i].x" :cy="orbit.points[i].y" r="5"
            style="filter:drop-shadow(0 0 1px #001219)" />
        </g>
        <g :transform="'translate('+tracer.x+' '+tracer.y+')'">
          <circle r="12" fill="#bcfff4" filter="url(#trace-glow)" />
          <circle r="4.6" fill="white" stroke="#06252e" stroke-width="1.5" />
        </g>
      </svg>
      <header>
        <small>STN–02　/　COPERNICUS　 ·　9.6° N　20.1° W</small>
        <h1>Gravity Slingshot Sandbox</h1>
        <button class="notes-toggle" aria-controls="flyby-notes" :aria-expanded="notes" @click="notes = !notes">{{ notes ? '−' : '＋' }}　Field Notes</button>
        <aside v-if="notes" id="flyby-notes" class="notes">
          <small>Orbital mechanics　/　02</small>
          <p v-for="line in lab.notes" :key="line">{{ line }}</p>
          <code>δ = 2 asin(1 / e)　·　{{ orbit.turn }}°</code>
        </aside>
      </header>
      <div class="instrument">
        <div class="instrument-inner">
          <small><i /> Parameters</small>
          <label>Velocity <output>{{ velocity.toFixed(2) }} km/s</output>
            <input v-model.number="velocity" type="range" :min="speed.min" :max="speed.max" :step="speed.step" :style="{ '--fill': (velocity-speed.min)/(speed.max-speed.min)*100+'%' }" aria-label="Velocity" />
          </label>
          <label>Periapsis <output>{{ altitude }} km</output>
            <input v-model.number="altitude" type="range" :min="height.min" :max="height.max" :step="height.step" :style="{ '--fill': (altitude-height.min)/(height.max-height.min)*100+'%' }" aria-label="Periapsis altitude" />
          </label>
          <div class="angle">Deflection <output>{{ orbit.turn }}°</output></div>
          <div class="buttons">
            <button class="run" @click="run">{{ running ? 'Ⅱ　Pause' : elapsed === 1 ? '▷　Replay' : elapsed ? '▷　Resume' : '▷　Run simulation' }}</button>
            <button aria-label="Reset simulation" @click="reset">↺</button>
          </div>
        </div>
      </div>
      <nav aria-label="Lunar stations">
        <RouterLink :to="lunarLabHashPath('terminator')" replace>01</RouterLink>
        <span>02</span>
        <RouterLink :to="lunarLabHashPath('bezier')" replace>03</RouterLink>
      </nav>
    </div>
  </section>
</template>

<style scoped>
.survey-ui { position:fixed; inset:0; z-index:4; color:#eef6ff; font:14px var(--mono); pointer-events:auto; overflow:hidden; }
.shade,.experiment {position:absolute; inset:0; pointer-events:none}
.shade {background:linear-gradient(#02060ad9,transparent 22%,transparent 60%,#01040aeb),linear-gradient(90deg,#02061133,transparent 38%,#01040a63)}
button,nav a {color:inherit; font:inherit; background:none; cursor:pointer; pointer-events:auto; border:none; padding:0}
button:hover,nav a:hover {color:#aafff9}
.return {position:absolute; top:clamp(78px,11svh,120px); left:5vw; border:1px solid #d3e8ff55; padding:10px 16px; border-radius:22px; background:#04091180; font:16px var(--font-ui)}
kbd {font-size:11px; opacity:.78; margin-left:10px}
.lock {position:absolute; width:min(48vw,56vh); aspect-ratio:1.4; left:50%; top:50%; text-align:center; background:linear-gradient(white,white) left top/22px 1px,linear-gradient(white,white) left top/1px 22px,linear-gradient(white,white) right top/22px 1px,linear-gradient(white,white) right top/1px 22px,linear-gradient(white,white) left bottom/22px 1px,linear-gradient(white,white) left bottom/1px 22px,linear-gradient(white,white) right bottom/22px 1px,linear-gradient(white,white) right bottom/1px 22px; background-repeat:no-repeat}
.lock i {position:absolute; width:110%; aspect-ratio:1; top:50%; left:50%; transform:translate(-50%,-50%); border-radius:50%; border:1px dashed #e3faff80}
.lock b {position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); font-size:32px; font-weight:200}
.lock span {position:absolute; left:85%; bottom:103%; white-space:nowrap; text-align:left; line-height:1.8; letter-spacing:2px; text-shadow:0 1px 5px black}
small {font:12px var(--mono); text-transform:uppercase; letter-spacing:2px; color:#c0f4f4; display:block}
.target,header {position:absolute; bottom:6%; left:5%; text-shadow:0 2px 14px black}
.target,h1 {font:400 clamp(32px,3.55vw,68px)/1.06 var(--font-display); margin:12px 0}
.readout {position:absolute; right:5%; bottom:7%; font-size:17px; display:flex; gap:16px; align-items:center}
.readout i {width:130px; height:10px; background:repeating-linear-gradient(90deg,#d6faff99 0 1px,transparent 1px 10px),linear-gradient(#ffffff80,#ffffff80) center/100% 1px no-repeat}
.experiment {opacity:var(--reveal)}
.trajectory {position:absolute; left:42%; top:49%; height:96%; width:80%; transform:translate(-50%,-50%); overflow:visible}
header,.instrument,nav {pointer-events:auto}
.instrument {margin-right:calc((1 - var(--reveal)) * -28px)}
header {transform:translateY(calc((1 - var(--reveal)) * 14px))}
.lock i::before {content:""; position:absolute; inset:-5px; border-radius:50%; background:repeating-conic-gradient(#fff9 0 .18deg,transparent .18deg 4deg); mask:radial-gradient(closest-side,transparent 97%,black 97%)}
.notes-toggle {font:17px var(--font-ui); padding:6px 0}
.notes {position:absolute; bottom:100%; width:min(430px,84vw); background:#070e18ed; padding:20px; border:1px solid #b6e5ee66; line-height:1.7; max-height:45svh; overflow:auto}
.notes p {margin:12px 0}
.instrument {position:absolute; right:4%; top:49%; width:clamp(250px,22vw,370px); transform:translateY(-50%); background:#dfffff77; --clip:polygon(16px 0,calc(100% - 16px) 0,100% 16px,100% calc(100% - 16px),calc(100% - 16px) 100%,16px 100%,0 calc(100% - 16px),0 16px); clip-path:var(--clip); padding:1px; backdrop-filter:blur(16px)}
.instrument-inner {padding:clamp(18px,1.6vw,30px); clip-path:var(--clip); background:linear-gradient(130deg,#101a23f5,#090f15f0); display:grid; gap:20px}
.instrument small i {display:inline-block; width:7px; height:7px; background:#abfffc; border-radius:50%; box-shadow:0 0 12px cyan; margin-right:7px}
label,.angle {display:grid; grid-template-columns:1fr auto; align-items:center; gap:8px}
output {font-variant-numeric:tabular-nums}
input {grid-column:1/-1; width:100%; height:18px; background:transparent; accent-color:#b2fff8; cursor:pointer}
input::-webkit-slider-runnable-track {height:2px; background:linear-gradient(90deg,#a9fff6 var(--fill),#ffffff45 var(--fill)); box-shadow:0 0 8px #5fffe644}
input::-webkit-slider-thumb {appearance:none; height:14px; width:14px; margin-top:-6px; border-radius:50%; background:radial-gradient(at 35% 30%,white,#92a6ab); box-shadow:0 0 9px #89e9fa88}
input {appearance:none}
input::-moz-range-track {height:2px; background:#b9ebe4}
.angle {font-size:12px; color:#a0c6c9}
.buttons {display:flex; gap:10px; border-top:1px solid #dff6ff35; padding-top:15px}
.buttons button {border:1px solid #beffff88; border-radius:5px; padding:10px; background:#96fff90a}
.run {flex:1}
nav {position:absolute; left:50%; bottom:7%; transform:translateX(-50%); display:flex; gap:12px; letter-spacing:2px; align-items:center}
nav a {opacity:.72; text-decoration:none; padding:8px}
nav span {color:#bffff8; border-bottom:1px solid}
@media(max-width:760px),(max-aspect-ratio:108/100) {
  .return {top:72px; font-size:14px}
  .trajectory {left:50%; top:31%; width:114vw; height:52svh}
  .instrument {margin-right:0; top:auto; bottom:16px; width:min(90%,460px); right:50%; transform:translateX(50%)}
  .instrument-inner {padding:15px 18px; gap:12px}
  header {bottom:286px; z-index:1}
  h1 {font-size:clamp(24px,6vw,34px); margin:7px 0}
  small {font-size:10px; letter-spacing:1px}
  .readout {right:5%; top:83px; bottom:auto; font-size:14px}
  .readout i {display:none}
  nav {bottom:234px; left:auto; right:6%; font-size:12px; transform:none}
  .lock span {left:20%; font-size:11px}
  .notes {max-height:32svh}
}
@media(max-height:600px) {
  .survey-ui {overflow-y:auto}
  .experiment {min-height:650px}
}
</style>
