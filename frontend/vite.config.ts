import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const proxyTarget = process.env.BUILDER_PROXY_TARGET ?? 'http://localhost:8080';
const longTimeoutMs = 35 * 60 * 1000;

export default defineConfig({
  plugins: [react()],
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
    proxy: {
      '/agent-builder': {
        target: proxyTarget,
        changeOrigin: true,
        timeout: longTimeoutMs,
        proxyTimeout: longTimeoutMs,
      },
    },
  },
});
