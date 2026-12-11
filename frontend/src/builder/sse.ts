import type { BuildStage } from './types';

export type SseParsedItem =
  | { type: 'comment'; text: string }
  | { type: 'data'; raw: unknown; eventId?: string; eventType?: string }
  | { type: 'parse_error'; rawText: string; error: string };

const VALID_STAGES: ReadonlySet<BuildStage> = new Set([
  'queued',
  'resolving_inputs',
  'understanding',
  'generating_code',
  'generating_config',
  'validating',
  'building_image',
  'publishing_image',
  'packaging',
  'finalizing',
  'done',
]);

export function createSseDecoder() {
  let buffer = '';

  function parseBlock(block: string): SseParsedItem[] {
    const items: SseParsedItem[] = [];
    const lines = block.split(/\r?\n/);
    const dataLines: string[] = [];
    let eventId: string | undefined;
    let eventType: string | undefined;

    for (const line of lines) {
      if (!line) continue;
      if (line.startsWith(':')) {
        items.push({ type: 'comment', text: line.slice(1).trim() });
        continue;
      }
      const colonIdx = line.indexOf(':');
      const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
      const rawValue = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
      const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;

      if (field === 'data') {
        dataLines.push(value);
      } else if (field === 'id') {
        eventId = value;
      } else if (field === 'event') {
        eventType = value;
      }
    }

    if (dataLines.length > 0) {
      const joined = dataLines.join('\n');
      try {
        const parsed = JSON.parse(joined);
        items.push({ type: 'data', raw: parsed, eventId, eventType });
      } catch (err) {
        items.push({
          type: 'parse_error',
          rawText: joined,
          error: err instanceof Error ? err.message : 'Invalid JSON in SSE frame',
        });
      }
    }

    return items;
  }

  return {
    push(chunkText: string): SseParsedItem[] {
      buffer += chunkText;
      const out: SseParsedItem[] = [];

      while (true) {
        const match = /\r?\n\r?\n/.exec(buffer);
        if (!match || match.index === undefined) break;
        const block = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        out.push(...parseBlock(block));
      }

      return out;
    },
    flush(): SseParsedItem[] {
      const trimmed = buffer.trim();
      buffer = '';
      if (!trimmed) return [];
      return parseBlock(trimmed);
    },
  };
}

export async function readSseStream(
  body: ReadableStream<Uint8Array>,
  onItem: (item: SseParsedItem) => void,
  onBytes?: () => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  const sse = createSseDecoder();

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        const tail = decoder.decode();
        if (tail) {
          for (const item of sse.push(tail)) onItem(item);
        }
        for (const item of sse.flush()) onItem(item);
        break;
      }
      if (value && value.byteLength > 0) {
        onBytes?.();
        const text = decoder.decode(value, { stream: true });
        for (const item of sse.push(text)) onItem(item);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function stageFromFrame(frame: unknown): BuildStage | null {
  if (!frame || typeof frame !== 'object') return null;
  const obj = frame as Record<string, unknown>;
  const ns = Array.isArray(obj.namespace) ? obj.namespace.map(String) : [];

  for (const entry of ns) {
    if (entry === 'task:code-generator') return 'generating_code';
    if (entry === 'task:config-generator') return 'generating_config';
    if (entry === 'task:container-builder') return 'building_image';
    if (entry === 'task:image-publisher') return 'publishing_image';
    if (entry === 'task:packager') return 'packaging';
  }

  const data = obj.data;
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>;
    if ('archive' in d) {
      const archive = d.archive as Record<string, unknown> | undefined;
      if (archive && typeof archive.status === 'string' && VALID_STAGES.has(archive.status as BuildStage)) {
        return archive.status as BuildStage;
      }
      return 'packaging';
    }
    const model = d.model;
    if (model && typeof model === 'object') {
      const m = model as Record<string, unknown>;
      if (typeof m.status === 'string' && VALID_STAGES.has(m.status as BuildStage)) {
        return m.status as BuildStage;
      }
    }
    if (typeof d.status === 'string' && VALID_STAGES.has(d.status as BuildStage)) {
      return d.status as BuildStage;
    }
  }

  return null;
}
