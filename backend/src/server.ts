import express, { type Express } from 'express';
import { createAgentsRouter, type AgentsRouterOptions } from './routes/agents.js';
import { InMemoryStore } from './store.js';

export interface AppOptions extends AgentsRouterOptions {
  store?: InMemoryStore;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  const store = options.store ?? new InMemoryStore();

  app.use(express.json({ limit: '2mb' }));
  app.use('/agent-builder', createAgentsRouter(store, options));

  return app;
}

export const app = createApp();
export default app;
