import { computed, readonly, ref, shallowRef } from 'vue';
import { profile } from '@/data/profile';

// The text and the projected controls live in separate stacking contexts.
const selected = ref(0);
const hovered = ref<number | null>(null);
const focused = ref<number | null>(null);
const preview = computed(() => hovered.value ?? focused.value);

function clearPreview() {
  hovered.value = null;
  focused.value = null;
}

function chapterEvents(index: number) {
  return {
    pointermove(event: PointerEvent) {
      if (event.pointerType !== 'touch') hovered.value = index;
    },
    pointerleave() { hovered.value = null; },
    focus(event: FocusEvent) {
      if ((event.target as HTMLElement).matches(':focus-visible')) {
        // Keyboard navigation takes precedence over a stationary pointer.
        hovered.value = null;
        focused.value = index;
      }
    },
    blur() { focused.value = null; },
  };
}

const signal = ref<number | null>(null);
const anchor = shallowRef<{ x: number; y: number; top: number } | null>(null);

export function useUranusChapters() {
  function selectChapter(index: number) {
    if (profile.chapters[index]) selected.value = index;
  }

  return { selectedChapter: readonly(selected), selectChapter, preview, chapterEvents, clearPreview, signal, anchor };
}
