import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import { localTelemetry } from './server/monitor.ts';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue(), localTelemetry()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
