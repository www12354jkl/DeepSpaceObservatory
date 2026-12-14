import { computed, ref } from 'vue';

export type LunarPhaseMode = 'live' | 'manual';

export interface LunarPhaseBridge {
  setPhase: (phase: number) => void;
}

// Reference astronomical new moon epoch: 2000-01-06 18:14 UTC
const KNOWN_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
export const SYNODIC_MONTH_DAYS = 29.530588853;
const SYNODIC_MONTH_MS = SYNODIC_MONTH_DAYS * 86400000;

export function wrapPhase(value: number): number {
  return ((value % 1) + 1) % 1;
}

export function computeLiveLunarPhase(date = new Date()): number {
  const diff = date.getTime() - KNOWN_NEW_MOON_MS;
  return wrapPhase(diff / SYNODIC_MONTH_MS);
}

export function computeLunarIllumination(phase: number): number {
  const p = wrapPhase(phase);
  return Math.round(((1 - Math.cos(p * Math.PI * 2)) / 2) * 100);
}

export function getLunarPhaseName(phase: number): string {
  const p = wrapPhase(phase);
  if (p < 0.03 || p >= 0.97) return 'New Moon';
  if (p < 0.22) return 'Waxing Crescent';
  if (p < 0.28) return 'First Quarter';
  if (p < 0.47) return 'Waxing Gibbous';
  if (p < 0.53) return 'Full Moon';
  if (p < 0.72) return 'Waning Gibbous';
  if (p < 0.78) return 'Last Quarter';
  return 'Waning Crescent';
}

const phaseMode = ref<LunarPhaseMode>('live');
const livePhase = ref<number>(computeLiveLunarPhase());
const manualPhase = ref<number>(livePhase.value);
let bridge: LunarPhaseBridge | null = null;
let tickerId: number | null = null;

function ensureLunarTicker() {
  if (tickerId !== null || typeof window === 'undefined') return;
  tickerId = window.setInterval(() => {
    if (phaseMode.value === 'live') {
      const next = computeLiveLunarPhase();
      livePhase.value = next;
      bridge?.setPhase(next);
    }
  }, 60000);
}

export function useLunarPhase() {
  ensureLunarTicker();

  const phase = computed(() =>
    wrapPhase(phaseMode.value === 'live' ? livePhase.value : manualPhase.value),
  );
  const illumination = computed(() => computeLunarIllumination(phase.value));
  const phaseName = computed(() => getLunarPhaseName(phase.value));
  const lunarAgeDays = computed(() => phase.value * SYNODIC_MONTH_DAYS);

  function registerLunarBridge(next: LunarPhaseBridge | null) {
    bridge = next;
    if (next) {
      next.setPhase(phase.value);
    }
  }

  function setManualPhase(nextPhase: number) {
    phaseMode.value = 'manual';
    const wrapped = wrapPhase(nextPhase);
    manualPhase.value = wrapped;
    bridge?.setPhase(wrapped);
  }

  function resetToLivePhase() {
    phaseMode.value = 'live';
    const nowPhase = computeLiveLunarPhase();
    livePhase.value = nowPhase;
    manualPhase.value = nowPhase;
    bridge?.setPhase(nowPhase);
  }

  return {
    phaseMode,
    phase,
    illumination,
    phaseName,
    lunarAgeDays,
    registerLunarBridge,
    setManualPhase,
    resetToLivePhase,
  };
}
