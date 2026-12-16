import { onMounted, onBeforeUnmount, ref, shallowRef } from 'vue';
import { demoTelemetry } from '../../content/tokens/demo';
import type { TokenTelemetry } from '@/data/telemetry';

export function useTokenTelemetry() {
  const data = shallowRef<TokenTelemetry>();
  const failed = ref(false);
  let request: AbortController | undefined;
  let timer = 0;

  function pause() {
    window.clearTimeout(timer);
    request?.abort();
    request = undefined;
  }

  async function refresh() {
    pause();
    if (document.hidden) return;
    if (!import.meta.env.DEV || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
      data.value ??= demoTelemetry();
      return;
    }
    const controller = (request = new AbortController());
    const timeout = window.setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch('/__local/telemetry', {
        signal: controller.signal,
        cache: 'no-store',
        mode: 'same-origin',
      });
      const next: TokenTelemetry = await response.json();
      if (request !== controller) return;
      if (!response.ok || next.version !== 1 || next.source !== 'local') throw Error();
      if (next.updatedAt !== data.value?.updatedAt) data.value = next;
      failed.value = false;
    } catch {
      if (request !== controller) return;
      failed.value = true;
      data.value ??= demoTelemetry();
    } finally {
      window.clearTimeout(timeout);
      if (request === controller) timer = window.setTimeout(refresh, 60000);
    }
  }

  onMounted(() => {
    void refresh();
    document.addEventListener('visibilitychange', refresh);
  });
  onBeforeUnmount(() => {
    pause();
    document.removeEventListener('visibilitychange', refresh);
  });
  return { data, failed, refresh };
}
