<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { WORLDS, type WorldKey } from '@/config/worlds';
import { useFlight } from '@/composables/useFlight';
import { useHud, type HudBearing, type HudFrameTelemetry } from '@/composables/useHud';
import { useSolarClock } from '@/composables/useSolarClock';
import { useLunarPhase } from '@/composables/useLunarPhase';

type TrackedPlanetKey = HudBearing['key'];
type LockablePlanetKey = TrackedPlanetKey | 'moon';

const WORLD_GLYPHS: Record<WorldKey, string> = {
  earth: '♁',
  moon: '☾',
  mars: '♂',
  saturn: '♄',
  uranus: '⛢',
};

const DEFAULT_BEARINGS: readonly HudBearing[] = [
  { key: 'earth', name: 'Earth', glyph: '♁', color: '#74ceff', bearingDeg: 0 },
  { key: 'mars', name: 'Mars', glyph: '♂', color: '#ff967b', bearingDeg: 256 },
  { key: 'saturn', name: 'Saturn', glyph: '♄', color: '#eed59b', bearingDeg: 70 },
  { key: 'uranus', name: 'Uranus', glyph: '⛢', color: '#9cd8db', bearingDeg: 312 },
];

// Docked compass strip: 2.6px/deg over [-120°, +480°] => 1560px seamless wrap band
const COMPASS_MIN_DEG = -120;
const COMPASS_MAX_DEG = 480;
const COMPASS_PX_PER_DEG = 2.6;
const COMPASS_STRIP_WIDTH = (COMPASS_MAX_DEG - COMPASS_MIN_DEG) * COMPASS_PX_PER_DEG;
const COMPASS_ZERO_OFFSET = -COMPASS_MIN_DEG * COMPASS_PX_PER_DEG;

interface CompassTick {
  key: number;
  x: number;
  h: number;
  major: boolean;
  medium: boolean;
  label: string | null;
}

const COMPASS_TICKS: CompassTick[] = (() => {
  const ticks: CompassTick[] = [];
  for (let i = 0; i <= (COMPASS_MAX_DEG - COMPASS_MIN_DEG) / 2.5; i += 1) {
    const deg = COMPASS_MIN_DEG + i * 2.5;
    const x = +(i * 2.5 * COMPASS_PX_PER_DEG).toFixed(2);
    const isMajor = Math.abs(deg % 30) < 0.01;
    const isMedium = !isMajor && Math.abs(deg % 10) < 0.01;
    const wrapped = ((Math.round(deg) % 360) + 360) % 360;
    ticks.push({
      key: i,
      x,
      h: isMajor ? 10 : isMedium ? 6.5 : 3.5,
      major: isMajor,
      medium: isMedium,
      label: isMajor ? `${wrapped}°` : null,
    });
  }
  return ticks;
})();

// Left/right vertical vernier ticks (precomputed once)
interface VernierTick {
  key: number;
  y: number;
  len: number;
  major: boolean;
  label: string | null;
}

const VERNIER_TICKS: VernierTick[] = (() => {
  const ticks: VernierTick[] = [];
  // Range -160..+160 around center y=170, step 5px (every 50px = 10° major)
  for (let step = -32; step <= 32; step += 1) {
    const y = 170 + step * 5;
    const major = step % 10 === 0;
    const medium = !major && step % 5 === 0;
    const degVal = -step; // + above, - below
    const label = major ? (degVal === 0 ? '0' : `${degVal > 0 ? '+' : ''}${degVal}`) : null;
    ticks.push({
      key: step,
      y,
      len: major ? 11 : medium ? 7 : 3.5,
      major,
      label,
    });
  }
  return ticks;
})();

// Curved flight azimuth arc geometry (centered at cx=230, cy=540, R=512)
const FLIGHT_ARC_CX = 230;
const FLIGHT_ARC_CY = 540;
const FLIGHT_ARC_R = 512;
const FLIGHT_ARC_DEG_SCALE = 0.42; // 30° sky -> 12.6° along arc

interface FlightArcTick {
  key: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  major: boolean;
}

const FLIGHT_ARC_TICKS: FlightArcTick[] = (() => {
  const list: FlightArcTick[] = [];
  for (let skyDeg = -66; skyDeg <= 66; skyDeg += 3) {
    const arcRad = (skyDeg * FLIGHT_ARC_DEG_SCALE * Math.PI) / 180;
    const sin = Math.sin(arcRad);
    const cos = Math.cos(arcRad);
    const major = skyDeg % 30 === 0;
    const medium = !major && skyDeg % 15 === 0;
    const tickLen = major ? 9.5 : medium ? 6.5 : 3.8;
    const rOuter = FLIGHT_ARC_R + tickLen;
    list.push({
      key: skyDeg,
      x1: +(FLIGHT_ARC_CX + FLIGHT_ARC_R * sin).toFixed(2),
      y1: +(FLIGHT_ARC_CY - FLIGHT_ARC_R * cos).toFixed(2),
      x2: +(FLIGHT_ARC_CX + rOuter * sin).toFixed(2),
      y2: +(FLIGHT_ARC_CY - rOuter * cos).toFixed(2),
      major,
    });
  }
  return list;
})();

const FLIGHT_ARC_LABEL_SLOTS = [-60, -30, 0, 30, 60].map((skyDeg) => {
  const arcRad = (skyDeg * FLIGHT_ARC_DEG_SCALE * Math.PI) / 180;
  const rText = FLIGHT_ARC_R + 17;
  return {
    skyOffset: skyDeg,
    x: +(FLIGHT_ARC_CX + rText * Math.sin(arcRad)).toFixed(2),
    y: +(FLIGHT_ARC_CY - rText * Math.cos(arcRad)).toFixed(2),
    rot: +(skyDeg * FLIGHT_ARC_DEG_SCALE).toFixed(2),
  };
});

// Attitude pitch ladder rungs
const PITCH_RUNGS = [-52, -40, -28, -16, 16, 28, 40, 52].map((y, idx) => ({
  y,
  halfW: idx % 2 === 0 ? 11 : 6,
  opacity: Math.abs(y) > 40 ? 0.24 : Math.abs(y) > 26 ? 0.38 : 0.56,
}));

const { currentWorld, isFlying, isDetailView, isStarMapOpen } = useFlight();
const { hudMode, fps, subscribeHudFrame } = useHud();
const { meridianLabel, facingPhase } = useSolarClock();
const { phaseName: lunarPhaseName, illumination: lunarIllumination } = useLunarPhase();

const isHidden = computed(() => isStarMapOpen.value || hudMode.value === 'clean');
const isTactical = computed(() => hudMode.value === 'tactical');

const flightTargetGlyph = computed(() => WORLD_GLYPHS[currentWorld.value]);
const flightTargetName = computed(() => WORLDS[currentWorld.value].catalog);

const rootClasses = computed(() => ({
  'is-hidden': isHidden.value,
  'is-minimal': hudMode.value === 'minimal',
  'is-tactical': isTactical.value,
  'is-flying': isFlying.value,
  'is-uranus': currentWorld.value === 'uranus',
  'is-detail': isDetailView.value && !isFlying.value,
}));

// DOM refs updated imperatively at 60fps (zero Vue reactive churn)
const compassViewportRef = ref<HTMLDivElement | null>(null);
const compassStripRef = ref<SVGSVGElement | null>(null);
const compassHeadingRef = ref<HTMLSpanElement | null>(null);
const bearingRefs: Record<TrackedPlanetKey, HTMLDivElement | null> = {
  earth: null,
  mars: null,
  saturn: null,
  uranus: null,
};
const bearingGlyphRefs: Record<TrackedPlanetKey, HTMLSpanElement | null> = {
  earth: null,
  mars: null,
  saturn: null,
  uranus: null,
};
const bearingNameRefs: Record<TrackedPlanetKey, HTMLSpanElement | null> = {
  earth: null,
  mars: null,
  saturn: null,
  uranus: null,
};

const leftVernierTicksRef = ref<SVGGElement | null>(null);
const rightVernierTicksRef = ref<SVGGElement | null>(null);

const flightLayerRef = ref<HTMLDivElement | null>(null);
const flightArcGroupRef = ref<SVGGElement | null>(null);
const flightArcLabelRefs = ref<SVGTextElement[]>([]);
const attitudeRollGroupRef = ref<SVGGElement | null>(null);
const leftArcProgressRef = ref<SVGPathElement | null>(null);
const rightArcProgressRef = ref<SVGPathElement | null>(null);
const warpValueRef = ref<HTMLSpanElement | null>(null);
const speedValueRef = ref<HTMLSpanElement | null>(null);
const deltaAuValueRef = ref<HTMLSpanElement | null>(null);
const etaValueRef = ref<HTMLSpanElement | null>(null);

const lockRootRef = ref<HTMLDivElement | null>(null);
const lockOuterCircleRef = ref<SVGCircleElement | null>(null);
const lockInnerCircleRef = ref<SVGCircleElement | null>(null);
const lockTickNRef = ref<SVGLineElement | null>(null);
const lockTickSRef = ref<SVGLineElement | null>(null);
const lockTickERef = ref<SVGLineElement | null>(null);
const lockTickWRef = ref<SVGLineElement | null>(null);
const lockLeaderRef = ref<SVGPolylineElement | null>(null);
const lockLeaderDotRef = ref<SVGCircleElement | null>(null);
const lockCalloutRef = ref<HTMLDivElement | null>(null);
const lockTitleRef = ref<HTMLSpanElement | null>(null);
const lockMetricRef = ref<HTMLSpanElement | null>(null);
const lockActionRef = ref<HTMLSpanElement | null>(null);

const scanPulseRef = ref<HTMLDivElement | null>(null);
const tacticalReticleRef = ref<HTMLDivElement | null>(null);

function setBearingEl(key: TrackedPlanetKey, el: unknown) {
  bearingRefs[key] = el instanceof HTMLDivElement ? el : null;
}
function setBearingGlyphEl(key: TrackedPlanetKey, el: unknown) {
  bearingGlyphRefs[key] = el instanceof HTMLSpanElement ? el : null;
}
function setBearingNameEl(key: TrackedPlanetKey, el: unknown) {
  bearingNameRefs[key] = el instanceof HTMLSpanElement ? el : null;
}

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = reducedMotionQuery.matches;
let viewportWidth = window.innerWidth;
let viewportHeight = window.innerHeight;
let compassHalfWidth = 190;

// Cached previous strings/values to avoid redundant DOM writes
let lastHeadingText = '';
let lastFlightBaseDeg = Number.NaN;
let lastWarpText = '';
let lastSpeedText = '';
let lastDeltaAuText = '';
let lastEtaText = '';
let lastFlightAlpha = -1;
let lastLocked = false;
let lastLockX = Number.NaN;
let lastLockY = Number.NaN;
let lastLockR = Number.NaN;
let lastLockDir = 0;
let lastLockVertDir = 0;
let lastLockTitle = '';
let lastLockMetric = '';
let lastLockAction = '';
let tripTotalAu = 1;
let wasFlying = false;
let scanAnim: Animation | null = null;
let unsubscribeHud: (() => void) | null = null;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function wrap360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function measureLayout() {
  viewportWidth = window.innerWidth;
  viewportHeight = window.innerHeight;
  if (compassViewportRef.value) {
    const w = compassViewportRef.value.clientWidth;
    if (w > 0) compassHalfWidth = w * 0.5;
  }
}

function handleReducedMotionChange(event: MediaQueryListEvent) {
  reducedMotion = event.matches;
  if (reducedMotion) {
    scanAnim?.cancel();
    scanAnim = null;
    if (leftVernierTicksRef.value) leftVernierTicksRef.value.style.transform = '';
    if (rightVernierTicksRef.value) rightVernierTicksRef.value.style.transform = '';
  }
}

function triggerScanPulse() {
  if (reducedMotion || isStarMapOpen.value || !scanPulseRef.value) return;
  scanAnim?.cancel();
  scanAnim = scanPulseRef.value.animate(
    [
      { opacity: 0, transform: 'translate3d(0, -4vh, 0)' },
      { opacity: 0.9, offset: 0.18 },
      { opacity: 0.72, offset: 0.75 },
      { opacity: 0, transform: 'translate3d(0, 102vh, 0)' },
    ],
    {
      duration: 240,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'none',
    },
  );
}

watch(isHidden, (hidden) => {
  if (!hidden) return;
  lastLocked = false;
  lockRootRef.value?.classList.remove('is-locked');
  tacticalReticleRef.value?.classList.remove('is-suppressed');
  if (flightLayerRef.value) {
    flightLayerRef.value.style.opacity = '0';
    lastFlightAlpha = 0;
  }
});

watch(hudMode, () => {
  triggerScanPulse();
});

function updateLockCalloutText(key: LockablePlanetKey) {
  let title = '';
  let metric = '';
  let action = '';
  if (key === 'earth') {
    title = 'LOCK · EARTH';
    metric = `1.00 AU · ${meridianLabel.value} ${facingPhase.value.toUpperCase()}`;
    action = 'DRAG TO ROTATE';
  } else if (key === 'moon') {
    title = 'LOCK · LUNA';
    metric = `384,400 KM · ${lunarPhaseName.value.toUpperCase()} ${lunarIllumination.value}%`;
    action = isDetailView.value ? 'CLICK TO RETURN' : 'DRAG TO SPIN · CLICK LAB';
  } else if (key === 'mars') {
    title = 'LOCK · MARS';
    metric = '1.52 AU · SURFACE OUTPOST';
    action = 'CLICK TO LAND';
  } else if (key === 'saturn') {
    title = 'LOCK · SATURN';
    metric = `${WORLDS.saturn.au.toFixed(2)} AU · GOLDEN HORIZON`;
    action = 'RING OBSERVATION';
  } else {
    title = 'LOCK · URANUS';
    metric = '19.22 AU · TILT 97.77°';
    action = isDetailView.value ? 'CLICK TO RETURN' : 'CLICK TO LAND · DRAG TO SPIN';
  }

  if (title !== lastLockTitle && lockTitleRef.value) {
    lockTitleRef.value.textContent = title;
    lastLockTitle = title;
  }
  if (metric !== lastLockMetric && lockMetricRef.value) {
    lockMetricRef.value.textContent = metric;
    lastLockMetric = metric;
  }
  if (action !== lastLockAction && lockActionRef.value) {
    lockActionRef.value.textContent = action;
    lastLockAction = action;
  }
}

function handleHudFrame(frame: HudFrameTelemetry) {
  // Track flight start total AU for right visor distance gauge
  if (frame.flying) {
    if (!wasFlying) {
      tripTotalAu = Math.max(frame.deltaAu, 0.25);
    } else if (frame.deltaAu > tripTotalAu) {
      tripTotalAu = frame.deltaAu;
    }
  } else if (wasFlying) {
    tripTotalAu = 1;
  }
  wasFlying = frame.flying;

  if (isHidden.value) return;

  const isDesktop = viewportWidth > 760;
  const pointerShiftDeg = reducedMotion ? 0 : frame.pointerNx * 14;
  const effectiveHeading = wrap360(frame.headingDeg + pointerShiftDeg);

  // 1. Docked Celestial Compass Tape
  if (!frame.flying) {
    if (compassStripRef.value) {
      const tx = -(effectiveHeading * COMPASS_PX_PER_DEG);
      compassStripRef.value.style.transform = `translate3d(${tx.toFixed(2)}px, 0, 0)`;
    }

    const headingRounded = `${Math.round(effectiveHeading).toString().padStart(3, '0')}°`;
    if (headingRounded !== lastHeadingText && compassHeadingRef.value) {
      compassHeadingRef.value.textContent = headingRounded;
      lastHeadingText = headingRounded;
    }

    // Hide the current world's own marker so only other destinations appear
    const activeWorld = currentWorld.value;
    const hiddenBearingKey: TrackedPlanetKey | null =
      activeWorld === 'earth' || activeWorld === 'mars' || activeWorld === 'uranus' || activeWorld === 'saturn'
        ? activeWorld
        : null;

    const bearings = frame.bearings.length > 0 ? frame.bearings : DEFAULT_BEARINGS;
    for (const b of bearings) {
      const el = bearingRefs[b.key];
      if (!el) continue;

      if (b.key === hiddenBearingKey) {
        el.style.opacity = '0';
        continue;
      }

      const delta = ((b.bearingDeg - effectiveHeading + 540) % 360) - 180;
      const dx = delta * COMPASS_PX_PER_DEG;
      const absDx = Math.abs(dx);
      const fadeStart = compassHalfWidth * 0.66;
      const fadeEnd = compassHalfWidth * 0.96;

      if (absDx >= fadeEnd) {
        el.style.opacity = '0';
      } else {
        const alpha = absDx <= fadeStart ? 1 : 1 - (absDx - fadeStart) / Math.max(fadeEnd - fadeStart, 1);
        el.style.opacity = alpha.toFixed(3);
        el.style.transform = `translate3d(${dx.toFixed(2)}px, 0, 0)`;
        el.style.setProperty('--bearing-color', b.color);
        const glyphEl = bearingGlyphRefs[b.key];
        if (glyphEl && glyphEl.textContent !== b.glyph) glyphEl.textContent = b.glyph;
        const nameEl = bearingNameRefs[b.key];
        const upperName = b.name.toUpperCase();
        if (nameEl && nameEl.textContent !== upperName) nameEl.textContent = upperName;
      }
    }
  }

  // 2. Left & Right Vertical Vernier Parallax (desktop only)
  if (isDesktop && !reducedMotion) {
    const vernierY = (frame.pointerNy * 28).toFixed(2);
    const tf = `translate3d(0, ${vernierY}px, 0)`;
    if (leftVernierTicksRef.value) leftVernierTicksRef.value.style.transform = tf;
    if (rightVernierTicksRef.value) rightVernierTicksRef.value.style.transform = tf;
  }

  // 3. Mid-Flight Curved HUD (fades cleanly with warpFactor so it never collides with ArrivalBanner)
  const flightAlpha = frame.flying ? smoothstep(0.025, 0.26, frame.warpFactor) : 0;
  if (
    flightLayerRef.value &&
    (Math.abs(flightAlpha - lastFlightAlpha) > 0.002 || (flightAlpha === 0 && lastFlightAlpha !== 0))
  ) {
    flightLayerRef.value.style.opacity = flightAlpha === 0 ? '0' : flightAlpha.toFixed(3);
    if (!reducedMotion) {
      const scale = 0.965 + flightAlpha * 0.035;
      flightLayerRef.value.style.transform = `scale(${scale.toFixed(4)})`;
    } else {
      flightLayerRef.value.style.transform = '';
    }
    lastFlightAlpha = flightAlpha;
  }

  if (flightAlpha > 0.004) {
    // 3a. Curved Top Azimuth Arc rotation + 30° labels
    const baseDeg = Math.round(effectiveHeading / 30) * 30;
    const fracDeg = effectiveHeading - baseDeg;
    if (flightArcGroupRef.value) {
      const rot = -(fracDeg * FLIGHT_ARC_DEG_SCALE);
      flightArcGroupRef.value.setAttribute(
        'transform',
        `rotate(${rot.toFixed(2)} ${FLIGHT_ARC_CX} ${FLIGHT_ARC_CY})`,
      );
    }
    if (baseDeg !== lastFlightBaseDeg) {
      lastFlightBaseDeg = baseDeg;
      const labels = flightArcLabelRefs.value;
      for (let i = 0; i < FLIGHT_ARC_LABEL_SLOTS.length; i += 1) {
        const slot = FLIGHT_ARC_LABEL_SLOTS[i]!;
        const node = labels[i];
        if (node) {
          node.textContent = `${wrap360(baseDeg + slot.skyOffset)}°`;
        }
      }
    }

    // 3b. Center Attitude Roll Horizon Reticle
    if (attitudeRollGroupRef.value) {
      const roll = reducedMotion ? 0 : clamp(frame.rollDeg * 2.4, -18, 18);
      attitudeRollGroupRef.value.setAttribute('transform', `rotate(${roll.toFixed(2)})`);
    }

    // 3c. Twin Curved Visor Arcs (desktop only)
    if (isDesktop) {
      const warpFill = clamp(frame.warpFactor, 0.04, 1);
      const distFill = clamp(frame.deltaAu / Math.max(tripTotalAu, 0.25), 0.04, 1);

      if (leftArcProgressRef.value) {
        leftArcProgressRef.value.style.strokeDashoffset = (100 * (1 - warpFill)).toFixed(2);
      }
      if (rightArcProgressRef.value) {
        rightArcProgressRef.value.style.strokeDashoffset = (100 * (1 - distFill)).toFixed(2);
      }

      const warpDisplay = `WARP ${(1 + frame.warpFactor * 1.2).toFixed(1)}×`;
      if (warpDisplay !== lastWarpText && warpValueRef.value) {
        warpValueRef.value.textContent = warpDisplay;
        lastWarpText = warpDisplay;
      }

      const speedDisplay = `${(frame.speedNorm * 0.85).toFixed(2)} c`;
      if (speedDisplay !== lastSpeedText && speedValueRef.value) {
        speedValueRef.value.textContent = speedDisplay;
        lastSpeedText = speedDisplay;
      }

      const deltaAuDisplay = `Δ ${frame.deltaAu.toFixed(2)} AU`;
      if (deltaAuDisplay !== lastDeltaAuText && deltaAuValueRef.value) {
        deltaAuValueRef.value.textContent = deltaAuDisplay;
        lastDeltaAuText = deltaAuDisplay;
      }

      const etaDisplay = `ETA ${Math.min(frame.etaSec, 99.9).toFixed(1)}s`;
      if (etaDisplay !== lastEtaText && etaValueRef.value) {
        etaValueRef.value.textContent = etaDisplay;
        lastEtaText = etaDisplay;
      }
    }
  }

  // 4. Target Lock-On Scan Reticle (desktop > 760px, docked, hovered planet)
  const lock = isDesktop && !frame.flying ? frame.lockedPlanet : null;
  const shouldLock = lock !== null;

  if (shouldLock !== lastLocked) {
    lastLocked = shouldLock;
    lockRootRef.value?.classList.toggle('is-locked', shouldLock);
    tacticalReticleRef.value?.classList.toggle('is-suppressed', shouldLock);
  }

  if (lock) {
    const r = clamp(lock.radiusPx * 0.42, 34, 72);
    const pointRight = lock.x < viewportWidth * 0.48;
    const dir = pointRight ? 1 : -1;
    const diag = isDetailView.value ? clamp(r * 0.84, 36, 54) : clamp(r * 1.12, 48, 78);
    const shelf = isDetailView.value ? 28 : 42;
    const vertDir = lock.y + r * 0.7071 + diag * 0.82 + 44 > viewportHeight - 48 ? -1 : 1;

    if (
      lockRootRef.value &&
      (Number.isNaN(lastLockX) || Math.abs(lock.x - lastLockX) > 0.25 || Math.abs(lock.y - lastLockY) > 0.25)
    ) {
      lockRootRef.value.style.transform = `translate3d(${lock.x.toFixed(1)}px, ${lock.y.toFixed(1)}px, 0)`;
      lastLockX = lock.x;
      lastLockY = lock.y;
    }

    if (
      Number.isNaN(lastLockR) ||
      Math.abs(r - lastLockR) > 0.4 ||
      dir !== lastLockDir ||
      vertDir !== lastLockVertDir
    ) {
      lastLockR = r;
      lastLockDir = dir;
      lastLockVertDir = vertDir;

      const rStr = r.toFixed(1);
      const innerRStr = Math.max(20, r - 5.5).toFixed(1);
      lockOuterCircleRef.value?.setAttribute('r', rStr);
      lockInnerCircleRef.value?.setAttribute('r', innerRStr);

      const t0 = (r + 3).toFixed(1);
      const t1 = (r + 10.5).toFixed(1);
      const nt0 = (-r - 3).toFixed(1);
      const nt1 = (-r - 10.5).toFixed(1);

      lockTickNRef.value?.setAttribute('y1', nt0);
      lockTickNRef.value?.setAttribute('y2', nt1);
      lockTickSRef.value?.setAttribute('y1', t0);
      lockTickSRef.value?.setAttribute('y2', t1);
      lockTickERef.value?.setAttribute('x1', t0);
      lockTickERef.value?.setAttribute('x2', t1);
      lockTickWRef.value?.setAttribute('x1', nt0);
      lockTickWRef.value?.setAttribute('x2', nt1);

      const sx = dir * r * 0.7071;
      const sy = vertDir * r * 0.7071;
      const ex = sx + dir * diag;
      const ey = sy + vertDir * diag * 0.82;
      const fx = ex + dir * shelf;
      const fy = ey;

      lockLeaderRef.value?.setAttribute(
        'points',
        `${sx.toFixed(1)},${sy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)} ${fx.toFixed(1)},${fy.toFixed(1)}`,
      );
      lockLeaderDotRef.value?.setAttribute('cx', fx.toFixed(1));
      lockLeaderDotRef.value?.setAttribute('cy', fy.toFixed(1));

      if (lockCalloutRef.value) {
        lockCalloutRef.value.classList.toggle('is-right', pointRight);
        const cx = fx + dir * 10;
        const cy = fy;
        lockCalloutRef.value.style.transform = pointRight
          ? `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translateY(-10px)`
          : `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-100%, -10px)`;
      }
    }

    updateLockCalloutText(lock.key);
  }
}

onMounted(() => {
  measureLayout();
  window.addEventListener('resize', measureLayout, { passive: true });
  reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
  unsubscribeHud = subscribeHudFrame(handleHudFrame);
});

onBeforeUnmount(() => {
  unsubscribeHud?.();
  unsubscribeHud = null;
  window.removeEventListener('resize', measureLayout);
  reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
  scanAnim?.cancel();
  scanAnim = null;
});
</script>

<template>
  <div class="observatory-hud-shell" aria-hidden="true">
    <div class="observatory-hud" :class="rootClasses">
      <!-- Outer 12px optical corner brackets -->
      <div class="hud-corners">
        <span class="hud-corner is-tl" />
        <span class="hud-corner is-tr" />
        <span class="hud-corner is-bl" />
        <span class="hud-corner is-br" />
      </div>

      <!-- Left & Right vertical vernier pitch scales (desktop only) -->
      <div class="hud-vernier hud-vernier-left">
        <svg class="vernier-svg" viewBox="0 0 38 340" width="38" height="340">
          <line class="vernier-spine" x1="1" y1="0" x2="1" y2="340" />
          <g ref="leftVernierTicksRef" class="vernier-ticks">
            <template v-for="t in VERNIER_TICKS" :key="t.key">
              <line
                class="vernier-tick"
                :class="{ 'is-major': t.major }"
                x1="1"
                :y1="t.y"
                :x2="1 + t.len"
                :y2="t.y"
              />
              <text v-if="t.label" class="vernier-label" x="16" :y="t.y + 3">
                {{ t.label }}
              </text>
            </template>
          </g>
          <line class="vernier-index" x1="0" y1="170" x2="16" y2="170" />
        </svg>
      </div>

      <div class="hud-vernier hud-vernier-right">
        <svg class="vernier-svg" viewBox="0 0 38 340" width="38" height="340">
          <line class="vernier-spine" x1="37" y1="0" x2="37" y2="340" />
          <g ref="rightVernierTicksRef" class="vernier-ticks">
            <template v-for="t in VERNIER_TICKS" :key="t.key">
              <line
                class="vernier-tick"
                :class="{ 'is-major': t.major }"
                x1="37"
                :y1="t.y"
                :x2="37 - t.len"
                :y2="t.y"
              />
              <text v-if="t.label" class="vernier-label is-right" x="22" :y="t.y + 3">
                {{ t.label }}
              </text>
            </template>
          </g>
          <line class="vernier-index" x1="38" y1="170" x2="22" y2="170" />
        </svg>
      </div>

      <!-- Docked Top-Center Celestial Compass Tape -->
      <div class="hud-compass-tape">
        <span ref="compassHeadingRef" class="compass-heading-badge">000°</span>
        <div ref="compassViewportRef" class="compass-viewport">
          <svg
            ref="compassStripRef"
            class="compass-strip"
            :width="COMPASS_STRIP_WIDTH"
            height="30"
            :viewBox="`0 0 ${COMPASS_STRIP_WIDTH} 30`"
            :style="{ marginLeft: `${-COMPASS_ZERO_OFFSET}px` }"
          >
            <line class="compass-baseline" x1="0" y1="27.5" :x2="COMPASS_STRIP_WIDTH" y2="27.5" />
            <template v-for="t in COMPASS_TICKS" :key="t.key">
              <line
                class="compass-tick"
                :class="{ 'is-major': t.major, 'is-medium': t.medium }"
                :x1="t.x"
                :y1="27.5 - t.h"
                :x2="t.x"
                y2="27.5"
              />
              <text v-if="t.label" class="compass-deg" :x="t.x" y="11.5">
                {{ t.label }}
              </text>
            </template>
          </svg>
          <span class="compass-center-needle" />

          <!-- Destination bearing diamonds & labels -->
          <div
            v-for="b in DEFAULT_BEARINGS"
            :key="b.key"
            :ref="(el) => setBearingEl(b.key, el)"
            class="compass-bearing"
            :style="{ '--bearing-color': b.color }"
          >
            <i class="bearing-diamond" />
            <span class="bearing-tag">
              <span :ref="(el) => setBearingGlyphEl(b.key, el)" class="bearing-glyph">{{ b.glyph }}</span>
              <span :ref="(el) => setBearingNameEl(b.key, el)" class="bearing-name">{{ b.name.toUpperCase() }}</span>
            </span>
          </div>
        </div>
      </div>

      <!-- Whisper-faint Tactical docked center optical reticle -->
      <div ref="tacticalReticleRef" class="hud-tactical-reticle">
        <svg viewBox="-36 -36 72 72" width="72" height="72">
          <circle class="tac-ring" cx="0" cy="0" r="18" />
          <line class="tac-tick" x1="0" y1="-29" x2="0" y2="-22" />
          <line class="tac-tick" x1="0" y1="22" x2="0" y2="29" />
          <line class="tac-tick" x1="-29" y1="0" x2="-22" y2="0" />
          <line class="tac-tick" x1="22" y1="0" x2="29" y2="0" />
          <circle class="tac-dot" cx="0" cy="0" r="1.2" />
        </svg>
      </div>

      <!-- Mid-Flight Curved Tactical HUD (imperative warpFactor alpha so it clears before ArrivalBanner) -->
      <div ref="flightLayerRef" class="hud-flight-layer">
        <!-- Curved top azimuth compass arc -->
        <div class="hud-flight-compass">
          <svg class="flight-compass-svg" viewBox="0 -2 460 88" preserveAspectRatio="xMidYMin meet">
            <defs>
              <linearGradient id="hud-flight-arc-fade" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
                <stop offset="18%" stop-color="#ffffff" stop-opacity="1" />
                <stop offset="82%" stop-color="#ffffff" stop-opacity="1" />
                <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
              </linearGradient>
              <mask id="hud-flight-arc-mask">
                <rect x="0" y="-2" width="460" height="88" fill="url(#hud-flight-arc-fade)" />
              </mask>
            </defs>

            <g mask="url(#hud-flight-arc-mask)">
              <path class="flight-arc-line" d="M 32 68 A 512 512 0 0 1 428 68" />
              <g ref="flightArcGroupRef">
                <line
                  v-for="t in FLIGHT_ARC_TICKS"
                  :key="t.key"
                  class="flight-arc-tick"
                  :class="{ 'is-major': t.major }"
                  :x1="t.x1"
                  :y1="t.y1"
                  :x2="t.x2"
                  :y2="t.y2"
                />
                <text
                  v-for="(slot, idx) in FLIGHT_ARC_LABEL_SLOTS"
                  :key="slot.skyOffset"
                  :ref="(el) => { if (el) flightArcLabelRefs[idx] = el as unknown as SVGTextElement; }"
                  class="flight-arc-deg"
                  :x="slot.x"
                  :y="slot.y"
                  :transform="`rotate(${slot.rot} ${slot.x} ${slot.y})`"
                >
                  {{ ((slot.skyOffset % 360) + 360) % 360 }}°
                </text>
              </g>
            </g>

            <!-- Active target chevron & destination label -->
            <polygon class="flight-target-chevron" points="230,36 224.5,45 235.5,45" />
            <text class="flight-target-label" x="230" y="64">
              {{ flightTargetGlyph }} {{ flightTargetName }}
            </text>
          </svg>
        </div>

        <!-- Center Attitude Roll Horizon Reticle -->
        <div class="hud-attitude">
          <svg class="attitude-svg" viewBox="-120 -72 240 144" width="240" height="144">
            <g ref="attitudeRollGroupRef">
              <!-- Pitch ladder -->
              <line
                v-for="rung in PITCH_RUNGS"
                :key="rung.y"
                class="attitude-pitch"
                :x1="-rung.halfW"
                :y1="rung.y"
                :x2="rung.halfW"
                :y2="rung.y"
                :style="{ opacity: rung.opacity }"
              />
              <!-- Broken horizontal attitude horizon wings -->
              <line class="attitude-wing" x1="-88" y1="0" x2="-22" y2="0" />
              <line class="attitude-cap" x1="-88" y1="-7" x2="-88" y2="7" />
              <line class="attitude-mid" x1="-54" y1="-4" x2="-54" y2="4" />

              <line class="attitude-wing" x1="22" y1="0" x2="88" y2="0" />
              <line class="attitude-cap" x1="88" y1="-7" x2="88" y2="7" />
              <line class="attitude-mid" x1="54" y1="-4" x2="54" y2="4" />

              <circle class="attitude-dot" cx="0" cy="0" r="2.2" />
            </g>
          </svg>
        </div>

        <!-- Left Curved Optical Visor Arc: WARP / speed c (desktop only) -->
        <div class="hud-visor hud-visor-left">
          <div class="visor-readout is-left">
            <span ref="warpValueRef" class="visor-primary">WARP 1.0×</span>
            <span ref="speedValueRef" class="visor-secondary">0.00 c</span>
          </div>
          <svg class="visor-arc-svg" viewBox="0 0 96 440">
            <path class="visor-guide" d="M 78 22 A 395 395 0 0 0 78 418" />
            <path class="visor-cap" d="M 78 22 L 88 28 M 78 418 L 88 412" />
            <path class="visor-gauge-track" d="M 56.7 348 A 385 385 0 0 1 56.7 92" />
            <path
              ref="leftArcProgressRef"
              class="visor-gauge-fill"
              d="M 56.7 348 A 385 385 0 0 1 56.7 92"
              pathLength="100"
              stroke-dasharray="100"
              stroke-dashoffset="100"
            />
            <line class="visor-notch" x1="44" y1="92" x2="61" y2="92" />
            <line class="visor-notch" x1="23" y1="220" x2="39" y2="220" />
            <line class="visor-notch" x1="44" y1="348" x2="61" y2="348" />
          </svg>
        </div>

        <!-- Right Curved Optical Visor Arc: Δ AU / ETA (desktop only) -->
        <div class="hud-visor hud-visor-right">
          <svg class="visor-arc-svg" viewBox="0 0 96 440">
            <path class="visor-guide" d="M 18 22 A 395 395 0 0 1 18 418" />
            <path class="visor-cap" d="M 18 22 L 8 28 M 18 418 L 8 412" />
            <path class="visor-gauge-track" d="M 39.3 348 A 385 385 0 0 0 39.3 92" />
            <path
              ref="rightArcProgressRef"
              class="visor-gauge-fill"
              d="M 39.3 348 A 385 385 0 0 0 39.3 92"
              pathLength="100"
              stroke-dasharray="100"
              stroke-dashoffset="100"
            />
            <line class="visor-notch" x1="35" y1="92" x2="52" y2="92" />
            <line class="visor-notch" x1="57" y1="220" x2="73" y2="220" />
            <line class="visor-notch" x1="35" y1="348" x2="52" y2="348" />
          </svg>
          <div class="visor-readout is-right">
            <span ref="deltaAuValueRef" class="visor-primary">Δ 0.00 AU</span>
            <span ref="etaValueRef" class="visor-secondary">ETA 0.0s</span>
          </div>
        </div>
      </div>

      <!-- Target Lock-On Scan Reticle (desktop > 760px, docked, hovered planet) -->
      <div ref="lockRootRef" class="hud-lock">
        <svg class="lock-svg" viewBox="-260 -220 520 440" width="520" height="440">
          <circle ref="lockOuterCircleRef" class="lock-outer-ring" cx="0" cy="0" r="52" />
          <circle ref="lockInnerCircleRef" class="lock-dashed-ring" cx="0" cy="0" r="46.5" />
          <line ref="lockTickNRef" class="lock-tick" x1="0" y1="-55" x2="0" y2="-62.5" />
          <line ref="lockTickSRef" class="lock-tick" x1="0" y1="55" x2="0" y2="62.5" />
          <line ref="lockTickERef" class="lock-tick" x1="55" y1="0" x2="62.5" y2="0" />
          <line ref="lockTickWRef" class="lock-tick" x1="-55" y1="0" x2="-62.5" y2="0" />
          <polyline ref="lockLeaderRef" class="lock-leader" points="-36.8,36.8 -94,84 -136,84" />
          <circle ref="lockLeaderDotRef" class="lock-leader-dot" cx="-136" cy="84" r="1.8" />
        </svg>
        <div ref="lockCalloutRef" class="lock-callout" :data-world="currentWorld">
          <span ref="lockTitleRef" class="lock-title" />
          <span ref="lockMetricRef" class="lock-metric" />
          <span ref="lockActionRef" class="lock-action" />
        </div>
      </div>

      <!-- Tactical Status Telemetry (bottom-right footer baseline, zero collision with SolarClock/Uranus tilt) -->
      <div v-if="isTactical" class="hud-tactical-status">
        <i class="tac-status-dot" />
        <span>TACTICAL HUD</span>
        <span class="tac-sep">·</span>
        <span>{{ fps }} FPS</span>
        <span class="tac-sep">·</span>
        <span>{{ isFlying ? 'EN ROUTE' : 'ORBIT LOCK' }}</span>
      </div>
    </div>

    <!-- 240ms subtle CRT mode-switch horizontal micro-scan pulse -->
    <div ref="scanPulseRef" class="hud-scan-pulse" />
  </div>
</template>

<style scoped>
.observatory-hud-shell {
  position: fixed;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  overflow: hidden;
  user-select: none;
}

.observatory-hud {
  position: absolute;
  inset: 0;
  opacity: 1;
  transition: opacity 240ms ease;
  --hud-stroke: color-mix(in srgb, var(--accent) 44%, #a8c2dc);
  --hud-bright: color-mix(in srgb, var(--accent) 82%, #eef6ff);
}

.observatory-hud.is-hidden {
  opacity: 0;
  visibility: hidden;
  transition: opacity 220ms ease, visibility 0s linear 220ms;
}

/* --- Outer 12px Corner Brackets --- */
.hud-corners {
  position: absolute;
  inset: 18px;
  opacity: 0.24;
  transition: opacity 280ms ease;
}

.is-tactical .hud-corners,
.is-flying .hud-corners {
  opacity: 0.62;
}

.hud-corner {
  position: absolute;
  width: 12px;
  height: 12px;
  border-color: var(--hud-stroke);
  border-style: solid;
  border-width: 0;
}

.hud-corner.is-tl {
  top: 0;
  left: 0;
  border-top-width: 1px;
  border-left-width: 1px;
  border-top-left-radius: 2px;
}

.hud-corner.is-tr {
  top: 0;
  right: 0;
  border-top-width: 1px;
  border-right-width: 1px;
  border-top-right-radius: 2px;
}

.hud-corner.is-bl {
  bottom: 0;
  left: 0;
  border-bottom-width: 1px;
  border-left-width: 1px;
  border-bottom-left-radius: 2px;
}

.hud-corner.is-br {
  bottom: 0;
  right: 0;
  border-bottom-width: 1px;
  border-right-width: 1px;
  border-bottom-right-radius: 2px;
}

/* --- Side Edge Vertical Vernier Ticks --- */
.hud-vernier {
  position: absolute;
  top: 50%;
  width: 38px;
  height: 340px;
  transform: translateY(-50%);
  opacity: 0.22;
  -webkit-mask-image: linear-gradient(180deg, transparent, #000 18%, #000 82%, transparent);
  mask-image: linear-gradient(180deg, transparent, #000 18%, #000 82%, transparent);
  transition: opacity 280ms ease;
}

.hud-vernier-left {
  left: 18px;
}

.hud-vernier-right {
  right: 18px;
}

.is-tactical .hud-vernier {
  opacity: 0.64;
}

.is-flying .hud-vernier {
  opacity: 0.5;
}

.is-detail .hud-vernier-right {
  opacity: 0.14;
}

.is-detail.is-tactical .hud-vernier-right {
  opacity: 0.3;
}

.vernier-svg {
  display: block;
  overflow: visible;
}

.vernier-spine {
  stroke: var(--hud-stroke);
  stroke-width: 0.8;
  opacity: 0.34;
}

.vernier-ticks {
  will-change: transform;
}

.vernier-tick {
  stroke: var(--hud-stroke);
  stroke-width: 0.85;
  opacity: 0.6;
}

.vernier-tick.is-major {
  stroke: var(--hud-bright);
  stroke-width: 1;
  opacity: 0.88;
}

.vernier-index {
  stroke: var(--hud-bright);
  stroke-width: 1.1;
  opacity: 0.92;
}

.vernier-label {
  fill: var(--hud-bright);
  font: 8.5px/1 var(--mono);
  letter-spacing: 0.04em;
  opacity: 0;
  transition: opacity 240ms ease;
}

.vernier-label.is-right {
  text-anchor: end;
}

.is-tactical .vernier-label {
  opacity: 0.62;
}

/* --- Top-Center Docked Celestial Compass Tape --- */
.hud-compass-tape {
  position: absolute;
  top: 16px;
  left: 50%;
  width: clamp(248px, 34vw, 412px);
  height: 56px;
  transform: translateX(-50%);
  opacity: 0.72;
  transition: opacity 260ms ease, transform 260ms ease;
}

.is-tactical .hud-compass-tape {
  opacity: 0.96;
}

.is-flying .hud-compass-tape {
  opacity: 0;
  transform: translateX(-50%) translateY(-6px);
}

.compass-heading-badge {
  position: absolute;
  top: -12px;
  left: 50%;
  transform: translateX(-50%);
  font: 9.5px/1 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.14em;
  color: var(--hud-bright);
  opacity: 0;
  text-shadow: 0 1px 8px #04070e;
  transition: opacity 220ms ease;
}

.is-tactical .compass-heading-badge {
  opacity: 0.88;
}

.compass-viewport {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 15%, #000 85%, transparent);
  mask-image: linear-gradient(90deg, transparent, #000 15%, #000 85%, transparent);
}

.compass-strip {
  position: absolute;
  top: 0;
  left: 50%;
  display: block;
  will-change: transform;
}

.compass-baseline {
  stroke: var(--hud-stroke);
  stroke-width: 0.8;
  opacity: 0.34;
}

.compass-tick {
  stroke: var(--hud-stroke);
  stroke-width: 0.85;
  opacity: 0.44;
}

.compass-tick.is-medium {
  opacity: 0.62;
}

.compass-tick.is-major {
  stroke: var(--hud-bright);
  stroke-width: 1;
  opacity: 0.82;
}

.compass-deg {
  fill: var(--text-muted);
  font: 9.5px/1 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.06em;
  text-anchor: middle;
  opacity: 0.72;
}

.is-tactical .compass-deg {
  fill: #d4e4f7;
  opacity: 0.92;
}

.compass-center-needle {
  position: absolute;
  top: 15px;
  left: 50%;
  width: 1px;
  height: 16px;
  transform: translateX(-50%);
  background: linear-gradient(180deg, transparent, var(--hud-bright) 35%, var(--hud-bright));
  box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 55%, transparent);
}

.compass-bearing {
  position: absolute;
  top: 30px;
  left: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  margin-left: -46px;
  width: 92px;
  opacity: 0;
  will-change: transform, opacity;
  text-shadow: 0 1px 10px #04070e;
}

.bearing-diamond {
  width: 5px;
  height: 5px;
  transform: rotate(45deg);
  background: var(--bearing-color, var(--accent));
  box-shadow: 0 0 7px color-mix(in srgb, var(--bearing-color, var(--accent)) 78%, transparent);
}

.bearing-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  font: 9.5px/1.1 var(--mono);
  letter-spacing: 0.11em;
  color: color-mix(in srgb, var(--bearing-color, var(--accent)) 84%, #eef6ff);
}

.bearing-glyph {
  font-size: 10px;
  line-height: 1;
}

/* --- Whisper-Faint Tactical Center Optical Reticle --- */
.hud-tactical-reticle {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  opacity: 0;
  transition: opacity 280ms ease;
}

.is-tactical:not(.is-flying):not(.is-detail) .hud-tactical-reticle {
  opacity: 0.18;
}

.is-tactical .hud-tactical-reticle.is-suppressed {
  opacity: 0;
}

.tac-ring {
  fill: none;
  stroke: var(--hud-stroke);
  stroke-width: 0.85;
  stroke-dasharray: 2.5 5;
}

.tac-tick {
  stroke: var(--hud-bright);
  stroke-width: 0.9;
}

.tac-dot {
  fill: var(--hud-bright);
}

/* --- Mid-Flight Curved Tactical HUD --- */
.hud-flight-layer {
  position: absolute;
  inset: 0;
  opacity: 0;
  will-change: opacity, transform;
}

.hud-flight-compass {
  position: absolute;
  top: 48px;
  left: 50%;
  width: clamp(260px, 38vw, 460px);
  transform: translateX(-50%);
}

.flight-compass-svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.flight-arc-line {
  fill: none;
  stroke: var(--hud-stroke);
  stroke-width: 1;
  opacity: 0.68;
}

.flight-arc-tick {
  stroke: var(--hud-stroke);
  stroke-width: 0.9;
  opacity: 0.56;
}

.flight-arc-tick.is-major {
  stroke: var(--hud-bright);
  stroke-width: 1.1;
  opacity: 0.92;
}

.flight-arc-deg {
  fill: #cdddf0;
  font: 10px/1 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.08em;
  text-anchor: middle;
  opacity: 0.78;
}

.flight-target-chevron {
  fill: var(--hud-bright);
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--accent) 70%, transparent));
}

.flight-target-label {
  fill: var(--hud-bright);
  font: 11px/1 var(--mono);
  letter-spacing: 0.16em;
  text-anchor: middle;
  filter: drop-shadow(0 1px 8px #04070e);
}

/* Center Attitude Roll Horizon Reticle */
.hud-attitude {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

.attitude-svg {
  display: block;
  overflow: visible;
}

.attitude-wing {
  stroke: var(--hud-bright);
  stroke-width: 1.2;
  opacity: 0.78;
}

.attitude-cap {
  stroke: var(--hud-bright);
  stroke-width: 1.2;
  opacity: 0.85;
}

.attitude-mid {
  stroke: var(--hud-stroke);
  stroke-width: 1;
  opacity: 0.68;
}

.attitude-pitch {
  stroke: var(--hud-stroke);
  stroke-width: 0.9;
}

.attitude-dot {
  fill: var(--hud-bright);
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--accent) 75%, transparent));
}

/* Twin Curved Optical Visor Arcs */
.hud-visor {
  position: absolute;
  top: 50%;
  display: flex;
  align-items: center;
  gap: 12px;
  transform: translateY(-50%);
}

.hud-visor-left {
  left: clamp(34px, 9.5vw, 178px);
}

.hud-visor-right {
  right: clamp(34px, 9.5vw, 178px);
}

.visor-arc-svg {
  width: clamp(64px, 6.2vw, 94px);
  height: clamp(270px, 50svh, 440px);
  overflow: visible;
  flex-shrink: 0;
}

.visor-guide {
  fill: none;
  stroke: var(--hud-stroke);
  stroke-width: 1.1;
  opacity: 0.56;
}

.visor-cap {
  fill: none;
  stroke: var(--hud-bright);
  stroke-width: 1.1;
  opacity: 0.72;
}

.visor-gauge-track {
  fill: none;
  stroke: var(--hud-stroke);
  stroke-width: 3.6;
  opacity: 0.18;
}

.visor-gauge-fill {
  fill: none;
  stroke: var(--hud-bright);
  stroke-width: 3.8;
  stroke-linecap: butt;
  filter: drop-shadow(0 0 7px color-mix(in srgb, var(--accent) 72%, transparent));
}

.visor-notch {
  stroke: var(--hud-bright);
  stroke-width: 1;
  opacity: 0.64;
}

.visor-readout {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 102px;
  font-family: var(--mono);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 12px #04070e;
  white-space: nowrap;
}

.visor-readout.is-left {
  align-items: flex-end;
  text-align: right;
}

.visor-readout.is-right {
  align-items: flex-start;
  text-align: left;
}

.visor-primary {
  font-size: 12.5px;
  line-height: 1.2;
  letter-spacing: 0.1em;
  color: var(--hud-bright);
}

.visor-secondary {
  font-size: 11px;
  line-height: 1.2;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}

/* --- Target Lock-On Scan Reticle --- */
.hud-lock {
  position: absolute;
  top: 0;
  left: 0;
  opacity: 0;
  will-change: transform, opacity;
  transition: opacity 180ms ease;
}

.hud-lock.is-locked {
  opacity: 1;
}

.lock-svg {
  position: absolute;
  top: -220px;
  left: -260px;
  display: block;
  overflow: visible;
}

.lock-outer-ring {
  fill: none;
  stroke: var(--hud-stroke);
  stroke-width: 1;
  opacity: 0.62;
  transform-box: fill-box;
  transform-origin: center;
  transform: scale(1.07);
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.hud-lock.is-locked .lock-outer-ring {
  transform: scale(1);
}

.lock-dashed-ring {
  fill: none;
  stroke: var(--hud-bright);
  stroke-width: 1;
  stroke-dasharray: 4.5 4.5;
  opacity: 0.78;
  transform-box: fill-box;
  transform-origin: center;
  animation: hud-reticle-spin 24s linear infinite;
}

@keyframes hud-reticle-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.lock-tick {
  stroke: var(--hud-bright);
  stroke-width: 1;
  opacity: 0.78;
}

.lock-leader {
  fill: none;
  stroke: var(--hud-stroke);
  stroke-width: 1;
  opacity: 0.82;
}

.lock-leader-dot {
  fill: var(--hud-bright);
  opacity: 0.9;
}

.lock-callout {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2.5px;
  text-align: right;
  white-space: nowrap;
  font-family: var(--mono);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 10px #04070e, 0 0 18px #04070e;
}

.lock-callout[data-world="saturn"] {
  background: #080a10bf;
  padding: 7px 10px;
  border-right: 1px solid var(--accent);
}
.lock-callout.is-right {
  align-items: flex-start;
  text-align: left;
}

.lock-title {
  font-size: 11px;
  line-height: 1.25;
  letter-spacing: 0.14em;
  color: var(--hud-bright);
}

.lock-metric {
  font-size: 10px;
  line-height: 1.25;
  letter-spacing: 0.1em;
  color: #cddbef;
  opacity: 0.86;
}

.lock-action {
  font-size: 9.5px;
  line-height: 1.25;
  letter-spacing: 0.12em;
  color: var(--text-muted);
  opacity: 0.76;
}

/* --- Bottom-Right Tactical Telemetry (aligned on footer baseline, zero collision) --- */
.hud-tactical-status {
  position: absolute;
  right: var(--gutter);
  bottom: 21px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font: 10.5px/1.3 var(--mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--accent) 56%, var(--text-muted));
  text-shadow: 0 1px 10px #04070e;
  white-space: nowrap;
}

.is-detail .hud-tactical-status {
  right: auto;
  left: var(--gutter);
}

.tac-status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent);
  animation: hud-pulse-dot 2.8s ease-in-out infinite;
}

.tac-sep {
  opacity: 0.48;
}

@keyframes hud-pulse-dot {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}

/* --- 240ms CRT Mode-Switch Scan Pulse --- */
.hud-scan-pulse {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  opacity: 0;
  background: linear-gradient(
    90deg,
    transparent,
    color-mix(in srgb, var(--accent) 55%, transparent) 22%,
    color-mix(in srgb, var(--accent) 90%, #fff) 50%,
    color-mix(in srgb, var(--accent) 55%, transparent) 78%,
    transparent
  );
  box-shadow:
    0 0 14px color-mix(in srgb, var(--accent) 65%, transparent),
    0 -14px 26px color-mix(in srgb, var(--accent) 20%, transparent);
  will-change: transform, opacity;
}

/* --- Responsive: Medium Desktop / Tablet --- */
@media (max-width: 1040px) {
  .hud-compass-tape {
    top: 80px;
    width: clamp(240px, 52vw, 370px);
  }

  .is-uranus.is-detail .hud-compass-tape {
    top: 16px;
    width: clamp(210px, 30vw, 330px);
  }

  .hud-flight-compass {
    top: 68px;
  }

  .hud-visor-left {
    left: 26px;
  }

  .hud-visor-right {
    right: 26px;
  }
}

/* --- Responsive: Mobile <= 760px (ultra-clean: compact top compass & subtle corner brackets only) --- */
@media (max-width: 760px) {
  .is-uranus.is-detail .hud-compass-tape {
    display: none;
  }

  .hud-corners {
    inset: 10px;
  }

  .hud-corner {
    width: 10px;
    height: 10px;
  }

  .hud-compass-tape {
    top: 56px;
    width: min(286px, calc(100vw - 44px));
    height: 50px;
  }

  .hud-flight-compass {
    top: 56px;
    width: min(300px, calc(100vw - 40px));
  }

  .compass-heading-badge,
  .hud-vernier,
  .hud-visor,
  .hud-lock,
  .hud-tactical-reticle,
  .hud-tactical-status {
    display: none;
  }
}

/* --- Reduced Motion --- */
@media (prefers-reduced-motion: reduce) {
  .observatory-hud,
  .hud-corners,
  .hud-vernier,
  .hud-compass-tape,
  .hud-tactical-reticle,
  .hud-lock,
  .lock-outer-ring,
  .compass-heading-badge,
  .vernier-label {
    transition: none;
  }

  .lock-dashed-ring,
  .tac-status-dot {
    animation: none;
  }

  .hud-scan-pulse {
    display: none;
  }
}
</style>
