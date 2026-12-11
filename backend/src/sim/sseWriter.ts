import type { Request, Response } from 'express';

export interface SseWriter {
  writeComment(comment: string): void;
  writeData(payload: unknown): void;
  isClosed(): boolean;
  close(): void;
}

export function createSseWriter(
  req: Request,
  res: Response,
  options: { heartbeatMs?: number } = {}
): SseWriter {
  const heartbeatMs = options.heartbeatMs ?? Number(process.env.HEARTBEAT_MS ?? 5000);
  let closed = false;

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let lastWriteAt = Date.now();

  const heartbeatTimer = setInterval(() => {
    if (closed) return;
    if (Date.now() - lastWriteAt >= Math.max(10, heartbeatMs - 5)) {
      safeWrite(': heartbeat\n\n');
    }
  }, Math.max(10, Math.min(heartbeatMs, 1000)));

  res.on('close', () => {
    closed = true;
    clearInterval(heartbeatTimer);
  });

  function safeWrite(chunk: string): void {
    if (closed || res.writableEnded) return;
    lastWriteAt = Date.now();
    res.write(chunk);
  }

  return {
    writeComment(comment: string) {
      safeWrite(`: ${comment}\n\n`);
    },
    writeData(payload: unknown) {
      safeWrite(`data: ${JSON.stringify(payload)}\n\n`);
    },
    isClosed() {
      return closed || res.writableEnded;
    },
    close() {
      if (closed) return;
      closed = true;
      clearInterval(heartbeatTimer);
      if (!res.writableEnded) {
        res.end();
      }
    },
  };
}
