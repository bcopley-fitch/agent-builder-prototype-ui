import { BUILDER_BASE } from './config';
import { readSseStream, stageFromFrame } from './sse';
import type { BuildEvent, BuildResult, BuilderClient } from './types';

export interface HttpClientOptions {
  baseUrl?: string;
  inactivityTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

function extractStructuredResponse(raw: unknown): BuildResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const data = obj.data;
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;

  const model = d.model as Record<string, unknown> | undefined;
  const candidate =
    (model && typeof model === 'object' ? model.structured_response : undefined) ??
    d.structured_response;

  if (!candidate || typeof candidate !== 'object') return null;
  const sr = candidate as Record<string, unknown>;
  const status = sr.status;
  if (status !== 'ready' && status !== 'needs_input' && status !== 'failed') {
    return null;
  }

  return {
    status,
    message: typeof sr.message === 'string' ? sr.message : '',
    questions: Array.isArray(sr.questions) ? sr.questions.map(String) : [],
    zipFile: typeof sr.zipFile === 'string' ? sr.zipFile : null,
    downloadUrl: typeof sr.downloadUrl === 'string' ? sr.downloadUrl : null,
    imageUri: typeof sr.imageUri === 'string' ? sr.imageUri : null,
    digest: typeof sr.digest === 'string' ? sr.digest : null,
  };
}

export function createHttpBuilderClient(options: HttpClientOptions = {}): BuilderClient {
  const baseUrl = (options.baseUrl ?? BUILDER_BASE).replace(/\/+$/, '');
  const inactivityTimeoutMs = options.inactivityTimeoutMs ?? DEFAULT_INACTIVITY_TIMEOUT_MS;
  const fetchFn = options.fetchImpl ?? fetch;

  return {
    async send(req, onEvent, signal) {
      const timeoutController = new AbortController();
      let timedOut = false;

      const forwardAbort = () => timeoutController.abort();
      if (signal.aborted) {
        timeoutController.abort();
      } else {
        signal.addEventListener('abort', forwardAbort, { once: true });
      }

      let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
      const resetInactivityTimer = () => {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        inactivityTimer = setTimeout(() => {
          timedOut = true;
          timeoutController.abort();
        }, inactivityTimeoutMs);
      };

      resetInactivityTimer();

      let response: Response;
      try {
        response = await fetchFn(`${baseUrl}/api/v1/agents`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            message: req.message,
            ...(req.threadId ? { threadId: req.threadId } : {}),
          }),
          signal: timeoutController.signal,
        });
      } catch (err) {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        signal.removeEventListener('abort', forwardAbort);

        if (timedOut) {
          onEvent({
            type: 'error',
            code: 'TIMEOUT',
            message: 'The builder stream timed out after 30 minutes without activity.',
            status: null,
          });
          return;
        }
        if (signal.aborted) {
          return;
        }
        onEvent({
          type: 'error',
          code: 'SIMULATOR_UNREACHABLE',
          message:
            err instanceof Error
              ? `Builder service unreachable (${err.message}).`
              : 'Builder service could not be reached.',
          status: null,
        });
        return;
      }

      if (!response.ok) {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        signal.removeEventListener('abort', forwardAbort);

        let code = `HTTP_${response.status}`;
        let message = `Builder request failed with status ${response.status}.`;
        try {
          const payload = (await response.json()) as {
            detail?: { error?: string; code?: string };
          };
          if (payload?.detail) {
            if (typeof payload.detail.code === 'string') code = payload.detail.code;
            if (typeof payload.detail.error === 'string') message = payload.detail.error;
          }
        } catch {
          // Keep status-based fallback message
        }

        if (response.status === 502 || response.status === 503 || response.status === 504) {
          code = 'SIMULATOR_UNREACHABLE';
        }

        onEvent({
          type: 'error',
          code,
          message,
          status: response.status,
        });
        return;
      }

      if (!response.body) {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        signal.removeEventListener('abort', forwardAbort);
        onEvent({
          type: 'error',
          code: 'EMPTY_STREAM',
          message: 'The builder returned an empty response stream.',
          status: response.status,
        });
        return;
      }

      let receivedTerminal = false;
      let lastStage: string | null = null;

      try {
        await readSseStream(
          response.body,
          (item) => {
            if (item.type === 'comment') {
              if (item.text.toLowerCase().includes('heartbeat')) {
                onEvent({ type: 'heartbeat' });
              }
              return;
            }
            if (item.type === 'parse_error') {
              onEvent({
                type: 'frame',
                raw: { parseError: item.error, rawText: item.rawText },
              });
              return;
            }

            const raw = item.raw;
            onEvent({ type: 'frame', raw, eventId: item.eventId });

            if (raw && typeof raw === 'object') {
              const obj = raw as Record<string, unknown>;
              if (obj.type === 'thread' && typeof obj.threadId === 'string') {
                onEvent({ type: 'thread', threadId: obj.threadId });
                return;
              }

              const stage = stageFromFrame(raw);
              if (stage && stage !== lastStage) {
                lastStage = stage;
                onEvent({ type: 'stage', stage });
              }

              const result = extractStructuredResponse(raw);
              if (result) {
                receivedTerminal = true;
                if (result.status === 'ready') {
                  onEvent({ type: 'stage', stage: 'done' });
                }
                onEvent({ type: 'result', result });
              }
            }
          },
          resetInactivityTimer
        );
      } catch (err) {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        signal.removeEventListener('abort', forwardAbort);

        if (timedOut) {
          onEvent({
            type: 'error',
            code: 'TIMEOUT',
            message: 'The builder stream timed out after 30 minutes without activity.',
            status: null,
          });
          return;
        }
        if (signal.aborted) {
          return;
        }
        onEvent({
          type: 'error',
          code: 'STREAM_ERROR',
          message:
            err instanceof Error
              ? err.message
              : 'The builder stream terminated unexpectedly.',
          status: null,
        });
        return;
      }

      if (inactivityTimer) clearTimeout(inactivityTimer);
      signal.removeEventListener('abort', forwardAbort);

      if (!receivedTerminal && !signal.aborted && !timedOut) {
        onEvent({
          type: 'error',
          code: 'STREAM_ENDED_PREMATURELY',
          message: 'The builder stopped responding before the build finished.',
          status: null,
        });
      }
    },
  };
}
