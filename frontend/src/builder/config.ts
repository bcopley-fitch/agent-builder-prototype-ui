export type BuilderMode = 'mock' | 'http';
export type MockTransport = 'stream' | 'durable';

const viteEnv =
  typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ? (import.meta as unknown as { env: Record<string, string | undefined> }).env
    : {};

const envMode = viteEnv.VITE_BUILDER_MODE;

export const BUILDER_MODE: BuilderMode =
  envMode === 'http' ? 'http' : envMode === 'mock' ? 'mock' : 'mock';

export const BUILDER_BASE = '/agent-builder';

const envTransport = viteEnv.VITE_MOCK_TRANSPORT;

export const MOCK_TRANSPORT: MockTransport =
  envTransport === 'durable' ? 'durable' : 'stream';
