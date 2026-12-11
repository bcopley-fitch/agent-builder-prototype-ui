import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApp as createBackendApp } from './backend/src/server.js';

// Default preview mode to live HTTP simulator unless explicitly overridden
process.env.VITE_BUILDER_MODE = process.env.VITE_BUILDER_MODE ?? 'http';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, 'frontend');
const distDir = path.resolve(frontendDir, 'dist');
const port = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startPreviewServer() {
  const app = express();

  // Mount backend simulator under /agent-builder in-process (same origin, no CORS/proxy)
  app.use(createBackendApp());

  if (isProduction) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      root: frontendDir,
      configFile: path.resolve(frontendDir, 'vite.config.ts'),
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Agent Studio preview server listening on http://0.0.0.0:${port}`);
  });
}

startPreviewServer().catch((err) => {
  console.error('Failed to start preview server:', err);
  process.exit(1);
});
