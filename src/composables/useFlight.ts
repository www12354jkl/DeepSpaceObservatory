import { computed, ref } from 'vue';
import { WORLDS, type WorldKey } from '@/config/worlds';
import type { FlightSpeedMode } from '@/scene/SolarEngine';

export type EarthDragState = '' | 'ready' | 'active';

const currentWorld = ref<WorldKey>('earth');
const isFlying = ref(false);
const isDetailView = ref(false);
const flightMode = ref<FlightSpeedMode>('cruise');
const isStarMapOpen = ref(false);
const sceneReady = ref(false);
const sceneError = ref<string | null>(null);
const transitAu = ref(1.0);
const arrivalVersion = ref(0);
const arrivalWorld = ref<WorldKey>('earth');
const earthDragState = ref<EarthDragState>('');
const marsPreviewHovered = ref(false);

export function useFlight() {
  const worldMeta = computed(() => WORLDS[currentWorld.value]);

  function setWorld(key: WorldKey) {
    currentWorld.value = key;
    document.documentElement.dataset.planet = key;
  }

  function setFlying(flying: boolean) {
    isFlying.value = flying;
  }

  function setTransitAu(au: number) {
    if (Math.abs(transitAu.value - au) >= 0.004) {
      transitAu.value = au;
    }
  }

  function triggerArrival(world: WorldKey) {
    isFlying.value = false;
    arrivalWorld.value = world;
    arrivalVersion.value += 1;
  }

  function toggleStarMap(open?: boolean) {
    isStarMapOpen.value = open ?? !isStarMapOpen.value;
  }

  function setFlightMode(mode: FlightSpeedMode) {
    flightMode.value = mode;
  }

  function setSceneReady(ready: boolean) {
    sceneReady.value = ready;
  }

  function setSceneError(message: string | null) {
    sceneError.value = message;
  }

  function setEarthDragState(state: EarthDragState) {
    earthDragState.value = state;
  }

  function setMarsPreviewHovered(hovered: boolean) {
    marsPreviewHovered.value = hovered;
  }

  return {
    currentWorld,
    worldMeta,
    isFlying,
    isDetailView,
    flightMode,
    isStarMapOpen,
    sceneReady,
    sceneError,
    transitAu,
    arrivalVersion,
    arrivalWorld,
    earthDragState,
    marsPreviewHovered,
    setWorld,
    setFlying,
    setTransitAu,
    triggerArrival,
    toggleStarMap,
    setFlightMode,
    setSceneReady,
    setSceneError,
    setEarthDragState,
    setMarsPreviewHovered,
  };
}
