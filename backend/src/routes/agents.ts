import express, { type Request, type Response, type Router } from 'express';
import { buildOpenApiDocument } from '../openapi.js';
import { runAgentSimulation } from '../sim/script.js';
import { createSseWriter } from '../sim/sseWriter.js';
import type { InMemoryStore } from '../store.js';

export interface AgentsRouterOptions {
  buildSeconds?: number;
  heartbeatMs?: number;
}

function isSafeZipFilename(rawParam: string, originalUrl: string): boolean {
  if (!rawParam || !rawParam.endsWith('.zip')) return false;
  if (rawParam.includes('..') || rawParam.includes('/') || rawParam.includes('\\') || rawParam.includes('\0')) {
    return false;
  }
  const lowerUrl = originalUrl.toLowerCase();
  if (lowerUrl.includes('%2e%2e') || lowerUrl.includes('%2f') || lowerUrl.includes('%5c')) {
    return false;
  }
  return /^[a-zA-Z0-9._-]+\.zip$/.test(rawParam);
}

export function createAgentsRouter(store: InMemoryStore, options: AgentsRouterOptions = {}): Router {
  const router = express.Router();

  router.get('/openapi.json', (_req: Request, res: Response) => {
    res.json(buildOpenApiDocument());
  });

  router.post('/api/v1/agents', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const message = body?.message;
    const threadId = body?.threadId;

    const details: Array<{ field: string; issue: string }> = [];
    if (typeof message !== 'string' || message.trim().length === 0) {
      details.push({ field: 'message', issue: 'must be a non-empty string' });
    }
    if (threadId !== undefined && threadId !== null && typeof threadId !== 'string') {
      details.push({ field: 'threadId', issue: 'must be a string when provided' });
    }

    if (details.length > 0) {
      res.status(422).json({
        detail: {
          error: 'Validation failed: message must be a non-empty string.',
          code: 'VALIDATION_ERROR',
          details,
        },
      });
      return;
    }

    const sse = createSseWriter(req, res, { heartbeatMs: options.heartbeatMs });
    try {
      await runAgentSimulation({
        message: message as string,
        incomingThreadId: typeof threadId === 'string' ? threadId : undefined,
        store,
        sse,
        buildSeconds: options.buildSeconds,
      });
    } catch (err) {
      if (!sse.isClosed()) {
        sse.writeData({
          namespace: [],
          data: {
            model: {
              structured_response: {
                status: 'failed',
                message: err instanceof Error ? err.message : 'Unexpected simulator error',
                questions: [],
                zipFile: null,
                downloadUrl: null,
              },
            },
          },
        });
        sse.writeData({
          namespace: [],
          data: { '_ParentNotifierMiddleware.after_agent': null },
        });
        sse.close();
      }
    }
  });

  router.get('/api/v1/agents', (req: Request, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    res.json({
      agents: store.listAgents({ status, q }),
    });
  });

  // Match downloads before :id so /downloads/foo.zip never falls into :id
  router.get('/api/v1/agents/downloads/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename ?? '');
    if (!isSafeZipFilename(filename, req.originalUrl)) {
      res.status(404).json({
        detail: {
          error: 'Archive not found',
          code: 'ARCHIVE_NOT_FOUND',
        },
      });
      return;
    }

    const data = store.getArchive(filename);
    if (!data) {
      res.status(404).json({
        detail: {
          error: 'Archive not found',
          code: 'ARCHIVE_NOT_FOUND',
        },
      });
      return;
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(data.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(data);
  });

  // Also reject deep download subpaths such as /downloads/../../secret
  router.get('/api/v1/agents/downloads/*', (_req: Request, res: Response) => {
    res.status(404).json({
      detail: {
        error: 'Archive not found',
        code: 'ARCHIVE_NOT_FOUND',
      },
    });
  });

  router.get('/api/v1/agents/:id', (req: Request, res: Response) => {
    const agent = store.getAgent(String(req.params.id ?? ''));
    if (!agent) {
      res.status(404).json({
        detail: {
          error: 'Agent not found',
          code: 'AGENT_NOT_FOUND',
        },
      });
      return;
    }
    res.json(agent);
  });

  return router;
}
