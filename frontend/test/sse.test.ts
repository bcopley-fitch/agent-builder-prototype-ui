import { describe, expect, it } from 'vitest';
import { createSseDecoder, stageFromFrame } from '../src/builder/sse';

describe('SSE incremental decoder', () => {
  it('handles chunk boundaries splitting frames and CRLF delimiters', () => {
    const decoder = createSseDecoder();

    const p1 = decoder.push(': stream-start\n\ndata: {"type":"thr');
    expect(p1).toEqual([{ type: 'comment', text: 'stream-start' }]);

    const p2 = decoder.push('ead","threadId":"thread-123"}\r\n\r\n: heart');
    expect(p2).toEqual([
      {
        type: 'data',
        raw: { type: 'thread', threadId: 'thread-123' },
        eventId: undefined,
        eventType: undefined,
      },
    ]);

    const p3 = decoder.push('beat\n\n');
    expect(p3).toEqual([{ type: 'comment', text: 'heartbeat' }]);
  });

  it('reports malformed JSON without throwing', () => {
    const decoder = createSseDecoder();
    const items = decoder.push('data: {bad json\n\n');
    expect(items).toHaveLength(1);
    expect(items[0].type).toBe('parse_error');
  });
});

describe('stageFromFrame', () => {
  it('maps sub-task namespaces and archive activity to BuildStage', () => {
    expect(stageFromFrame({ namespace: ['task:code-generator'], data: {} })).toBe(
      'generating_code'
    );
    expect(stageFromFrame({ namespace: ['task:config-generator'], data: {} })).toBe(
      'generating_config'
    );
    expect(stageFromFrame({ namespace: [], data: { archive: { status: 'packaging' } } })).toBe(
      'packaging'
    );
    expect(stageFromFrame({ namespace: [], data: { model: { status: 'validating' } } })).toBe(
      'validating'
    );
    expect(stageFromFrame({ namespace: ['unknown'], data: {} })).toBeNull();
  });
});
