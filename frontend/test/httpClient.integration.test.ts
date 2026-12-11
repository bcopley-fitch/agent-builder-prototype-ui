import { describe, expect, it } from 'vitest';
import { compileSpec } from '../src/builder/compileSpec';
import { createInitialSpec } from '../src/builder/fixtures';
import { createHttpBuilderClient } from '../src/builder/httpClient';
import type { BuildEvent } from '../src/builder/types';

const builderUrl = process.env.BUILDER_URL;

describe.skipIf(!builderUrl)('httpClient integration against live simulator', () => {
  it('streams thread -> stages -> ready result for compiled specification', async () => {
    const client = createHttpBuilderClient({
      baseUrl: `${builderUrl!.replace(/\/+$/, '')}/agent-builder`,
    });

    const spec = createInitialSpec();
    spec.name = 'Integration Test Agent';
    spec.slug = 'integration-test-agent';
    spec.description = 'Verifies live simulator SSE flow';
    spec.systemPrompt = 'Verify integration pipeline for {{target}}.';
    spec.promptVariables = { target: 'smoke-test' };

    const { message } = compileSpec(spec);
    const events: BuildEvent[] = [];
    const controller = new AbortController();

    await client.send({ message }, (ev) => events.push(ev), controller.signal);

    expect(events.some((e) => e.type === 'thread')).toBe(true);
    expect(events.some((e) => e.type === 'stage')).toBe(true);

    const resultEvent = events.find((e) => e.type === 'result');
    expect(resultEvent).toBeDefined();
    if (resultEvent && resultEvent.type === 'result') {
      expect(resultEvent.result.status).toBe('ready');
      expect(resultEvent.result.zipFile).toBe('integration-test-agent.zip');
    }
  }, 45000);
});
