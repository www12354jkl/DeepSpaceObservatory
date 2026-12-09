import { useRoute, useRouter } from 'vue-router';
import { WORLDS } from '@/config/worlds';

export function useOrbitalView() {
  const route = useRoute();
  const router = useRouter();

  function closeDetail() {
    if (!route.meta.detail) return;
    const cover = WORLDS[route.meta.world].route;
    const previous = router.options.history.state.back;
    if (typeof previous === 'string' && router.resolve(previous).path === cover) router.back();
    else void router.replace(cover);
  }

  function toggleDetail() {
    if (route.meta.detail) closeDetail();
    else if (route.meta.detailPath) void router.push(route.meta.detailPath);
  }

  return { closeDetail, toggleDetail };
}
