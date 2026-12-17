export interface OpticalSheenHandlers {
  onPointerMove: (event: PointerEvent) => void;
  onPointerLeave: (event: PointerEvent) => void;
}

const reducedMotionQuery =
  typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

export function useOpticalSheen(): OpticalSheenHandlers {
  function onPointerMove(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || reducedMotionQuery?.matches) return;
    const el = event.currentTarget;
    if (!(el instanceof HTMLElement)) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    el.style.setProperty('--mx', `${x.toFixed(1)}px`);
    el.style.setProperty('--my', `${y.toFixed(1)}px`);
    el.style.setProperty('--sheen', '1');
  }

  function onPointerLeave(event: PointerEvent) {
    const el = event.currentTarget;
    if (!(el instanceof HTMLElement)) return;
    el.style.setProperty('--sheen', '0');
  }

  return { onPointerMove, onPointerLeave };
}
