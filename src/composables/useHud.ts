import { readonly, ref } from 'vue';

export type HudMode = 'minimal' | 'tactical' | 'clean';

export interface HudBearing {
  key: 'earth' | 'mars' | 'saturn' | 'uranus';
  name: string;
  glyph: string;
  color: string;
  bearingDeg: number; // 0..360
}

export interface HudLockedPlanet {
  key: 'earth' | 'moon' | 'mars' | 'saturn' | 'uranus';
  x: number;
  y: number;
  radiusPx: number;
}

export interface HudFrameTelemetry {
  flying: boolean;
  warpFactor: number;
  speedNorm: number;
  rollDeg: number;
  au: number;
  deltaAu: number;
  etaSec: number;
  headingDeg: number;
  pointerNx: number;
  pointerNy: number;
  bearings: HudBearing[];
  lockedPlanet: HudLockedPlanet | null;
}

export type HudFrameInput = Omit<HudFrameTelemetry, 'pointerNx' | 'pointerNy'> &
  Partial<Pick<HudFrameTelemetry, 'pointerNx' | 'pointerNy'>>;

export type HudFrameListener = (frame: HudFrameTelemetry) => void;

const HUD_MODE_ORDER: readonly HudMode[] = ['minimal', 'tactical', 'clean'];

const hudMode = ref<HudMode>('minimal');
const fpsRef = ref(60);
const fps = readonly(fpsRef);
const lockedPlanet = ref<HudLockedPlanet | null>(null);

const listeners = new Set<HudFrameListener>();
let latestPointerNx = 0;
let latestPointerNy = 0;
let fpsWindowStart = 0;
let fpsFrameCount = 0;

function updateFps(): void {
  const now = performance.now();
  if (fpsWindowStart === 0) {
    fpsWindowStart = now;
    fpsFrameCount = 0;
    return;
  }
  fpsFrameCount += 1;
  const elapsed = now - fpsWindowStart;
  if (elapsed >= 500) {
    if (elapsed <= 2500) {
      const measured = Math.round((fpsFrameCount * 1000) / elapsed);
      const clamped = Math.max(1, Math.min(240, measured));
      if (fpsRef.value !== clamped) {
        fpsRef.value = clamped;
      }
    }
    fpsWindowStart = now;
    fpsFrameCount = 0;
  }
}

function syncLockedPlanet(next: HudLockedPlanet | null): void {
  const prev = lockedPlanet.value;
  if (next === null) {
    if (prev !== null) lockedPlanet.value = null;
    return;
  }
  if (
    prev === null ||
    prev.key !== next.key ||
    Math.abs(prev.x - next.x) > 0.5 ||
    Math.abs(prev.y - next.y) > 0.5 ||
    Math.abs(prev.radiusPx - next.radiusPx) > 0.5
  ) {
    lockedPlanet.value = {
      key: next.key,
      x: next.x,
      y: next.y,
      radiusPx: next.radiusPx,
    };
  }
}

function cycleHudMode(): void {
  const idx = HUD_MODE_ORDER.indexOf(hudMode.value);
  hudMode.value = HUD_MODE_ORDER[(idx + 1) % HUD_MODE_ORDER.length];
}

function setHudMode(mode: HudMode): void {
  hudMode.value = mode;
}

function setHudPointer(nx: number, ny: number): void {
  latestPointerNx = Number.isFinite(nx) ? nx : 0;
  latestPointerNy = Number.isFinite(ny) ? ny : 0;
}

function publishHudFrame(frame: HudFrameInput): void {
  updateFps();
  syncLockedPlanet(frame.lockedPlanet);

  const merged: HudFrameTelemetry = {
    ...frame,
    pointerNx: latestPointerNx,
    pointerNy: latestPointerNy,
  };

  for (const listener of listeners) {
    listener(merged);
  }
}

function subscribeHudFrame(listener: HudFrameListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useHud() {
  return {
    hudMode,
    fps,
    lockedPlanet,
    cycleHudMode,
    setHudMode,
    publishHudFrame,
    subscribeHudFrame,
    setHudPointer,
  };
}
