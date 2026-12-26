import { useRoute, useRouter } from 'vue-router';
import { WORLDS } from '@/config/worlds';

export function useOrbitalView() {
  const route = useRoute();
  const router = useRouter();

  function closeDetail() {
    if (!route.meta.detail) return;
    const cover = WORLDS[route.meta.world].route;
    const { back, replaced } = router.options.history.state;
    // A manually entered fragment can inherit the cover's back pointer while
    // the browser's previous entry is still the dossier.
    const fragmentEntry = route.name === 'uranus-profile' && route.hash && replaced;
    if (!fragmentEntry && typeof back === 'string' && router.resolve(back).path === cover) router.back();
    else void router.replace(cover);
  }

  function toggleDetail() {
    if (route.meta.detail) closeDetail();
    else if (route.meta.detailPath) void router.push(route.meta.detailPath);
  }

  return { closeDetail, toggleDetail };
}
