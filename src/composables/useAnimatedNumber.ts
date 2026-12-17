import { onBeforeUnmount, readonly, ref, watch, type Ref } from 'vue';

const reducedMotionQuery =
  typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

export function useAnimatedNumber(
  source: () => number | null,
  durationMs = 380,
): Readonly<Ref<number | null>> {
  const initial = source();
  const display = ref<number | null>(initial);
  let rafId = 0;

  function stop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  watch(
    source,
    (next) => {
      stop();
      const from = display.value;
      if (
        next === null ||
        from === null ||
        !Number.isFinite(next) ||
        !Number.isFinite(from) ||
        durationMs <= 0 ||
        reducedMotionQuery?.matches ||
        Math.abs(next - from) < 1e-6
      ) {
        display.value = next;
        return;
      }

      const start = performance.now();
      const delta = next - from;
      function tick(now: number) {
        const t = Math.min(1, (now - start) / durationMs);
        const eased = 1 - (1 - t) ** 3;
        display.value = t >= 1 ? next : from! + delta * eased;
        if (t < 1) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          rafId = 0;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    },
    { flush: 'sync' },
  );

  onBeforeUnmount(stop);
  return readonly(display);
}
