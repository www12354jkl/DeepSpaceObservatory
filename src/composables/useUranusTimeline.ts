import { readonly, ref } from 'vue';
import { profile } from '@/data/profile';

const selectedMilestone = ref(profile.trajectory.length - 1);

export function useUranusTimeline() {
  function selectMilestone(index: number, reveal = false) {
    const item = profile.trajectory[index];
    if (!item) return;
    selectedMilestone.value = index;
    if (reveal) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.getElementById(`uranus-year-${item.year}`)?.scrollIntoView({
        block: 'nearest',
        behavior: reduced ? 'auto' : 'smooth',
      });
    }
  }

  return { selectedMilestone: readonly(selectedMilestone), selectMilestone };
}
