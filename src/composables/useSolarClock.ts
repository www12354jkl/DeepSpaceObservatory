import { computed, ref } from 'vue';
import type { SolarClockMode, SolarPhaseName } from '@/scene/SolarEngine';

export interface SolarClockBridge {
  setManualHour: (hour: number) => void;
  setMode: (mode: SolarClockMode) => void;
}

function wrapHour(h: number): number {
  return ((h % 24) + 24) % 24;
}

function getLocalHourNow(): number {
  const now = new Date();
  return (
    now.getHours() +
    now.getMinutes() / 60 +
    now.getSeconds() / 3600 +
    now.getMilliseconds() / 3600000
  );
}

function formatClock(h: number, withSeconds: boolean): string {
  const totalSec = Math.floor(wrapHour(h) * 3600) % 86400;
  const hh = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return withSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
}

function formatLongitude(deg: number): string {
  const rounded = Math.round(deg);
  if (rounded === 0 || Math.abs(rounded) === 180) {
    return `${Math.abs(rounded)}°`;
  }
  return `${Math.abs(rounded)}°${rounded > 0 ? 'E' : 'W'}`;
}

const clockMode = ref<SolarClockMode>('realtime');
const solarHour = ref<number>(getLocalHourNow());
const liveClockTick = ref<number>(getLocalHourNow());
const facingLongitude = ref<number>(0);
const subsolarLongitude = ref<number>(0);
const facingPhase = ref<SolarPhaseName>('Night');
const showTelemetry = ref<boolean>(false);

let bridge: SolarClockBridge | null = null;
let tickerId: number | null = null;
let telemetryHideTimer: number | null = null;

function ensureClockTicker() {
  if (tickerId !== null || typeof window === 'undefined') return;
  // 独立于 60fps 渲染循环的 250ms 定时器，确保开启「减少动态效果」时 1× 真实自转秒钟仍正常走字
  tickerId = window.setInterval(() => {
    if (clockMode.value === 'realtime') {
      liveClockTick.value = getLocalHourNow();
    }
  }, 250);
}

export function useSolarClock() {
  ensureClockTicker();

  const displayHour = computed(() =>
    wrapHour(clockMode.value === 'realtime' ? liveClockTick.value : solarHour.value),
  );

  const formattedTime = computed(() =>
    formatClock(displayHour.value, clockMode.value === 'realtime'),
  );

  const phaseLabel = computed(() => {
    if (clockMode.value === 'manual') return 'Manual Spin';
    if (clockMode.value === 'slow') return 'Slow Orbit';
    return '1× Real-Time';
  });

  function registerBridge(next: SolarClockBridge | null) {
    bridge = next;
  }

  function syncFromEngine(
    hour: number,
    mode: SolarClockMode,
    nextFacingLon?: number,
    nextSubsolarLon?: number,
    nextFacingPhase?: SolarPhaseName,
  ) {
    if (clockMode.value !== mode) clockMode.value = mode;
    if (mode !== 'realtime') {
      solarHour.value = wrapHour(hour);
    }
    if (typeof nextFacingLon === 'number') {
      const rounded = Math.round(nextFacingLon);
      if (facingLongitude.value !== rounded) facingLongitude.value = rounded;
    }
    if (typeof nextSubsolarLon === 'number') {
      const rounded = Math.round(nextSubsolarLon);
      if (subsolarLongitude.value !== rounded) subsolarLongitude.value = rounded;
    }
    if (nextFacingPhase && facingPhase.value !== nextFacingPhase) {
      facingPhase.value = nextFacingPhase;
    }
  }

  function notifyInteraction(active: boolean) {
    if (typeof window === 'undefined') return;
    if (telemetryHideTimer !== null) {
      window.clearTimeout(telemetryHideTimer);
      telemetryHideTimer = null;
    }
    if (active) {
      showTelemetry.value = true;
    } else {
      telemetryHideTimer = window.setTimeout(() => {
        showTelemetry.value = false;
        telemetryHideTimer = null;
      }, 1500);
    }
  }

  const meridianLabel = computed(() => formatLongitude(facingLongitude.value));
  const subsolarLabel = computed(() => formatLongitude(subsolarLongitude.value));

  function setManualHour(hour: number) {
    clockMode.value = 'manual';
    solarHour.value = wrapHour(hour);
    bridge?.setManualHour(hour);
  }

  function toggleSlowSpin() {
    const next: SolarClockMode = clockMode.value === 'slow' ? 'realtime' : 'slow';
    clockMode.value = next;
    if (next === 'realtime') liveClockTick.value = getLocalHourNow();
    bridge?.setMode(next);
  }

  function resetToRealtime() {
    clockMode.value = 'realtime';
    liveClockTick.value = getLocalHourNow();
    bridge?.setMode('realtime');
  }

  return {
    clockMode,
    displayHour,
    formattedTime,
    phaseLabel,
    facingPhase,
    meridianLabel,
    subsolarLabel,
    showTelemetry,
    registerBridge,
    syncFromEngine,
    notifyInteraction,
    setManualHour,
    toggleSlowSpin,
    resetToRealtime,
  };
}
