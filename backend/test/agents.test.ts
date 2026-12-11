import JSZip from 'jszip';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server.js';

function parseSseDataFrames(bodyText: string): Array<{ rawLine: string; json?: unknown }> {
  const blocks = bodyText.split(/\r?\n\r?\n/).filter((b) => b.trim().length > 0);
  const frames: Array<{ rawLine: string; json?: unknown }> = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    for (const line of lines) {
      if (line.startsWith(':')) {
        frames.push({ rawLine: line });
      } else if (line.startsWith('data:')) {
        const jsonText = line.slice(5).trim();
        frames.push({ rawLine: line, json: JSON.parse(jsonText) });
      }
    }
  }
  return frames;
}

describe('Backend agent builder simulator', () => {
  it('returns 422 VALIDATION_ERROR for empty or invalid POST body', async () => {
    const app = createApp({ buildSeconds: 0.05 });
    const res = await request(app).post('/agent-builder/api/v1/agents').send({ message: '   ' });

    expect(res.status).toBe(422);
    expect(res.body.detail).toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(typeof res.body.detail.error).toBe('string');
  });

  it('streams thread frame first, exact progress frames, terminal result, and final notifier', async () => {
    const app = createApp({ buildSeconds: 0.05 });
    const configPayload = {
      name: 'Compliance Checker',
      slug: 'compliance-checker',
      description: 'Checks vendor agreements',
      model: 'example-model',
      language: 'python',
      systemPrompt: 'Analyze clauses',
      promptVariables: {},
      tools: [],
      collaboratorAgents: [],
      skills: [],
      containerConfig: {
        baseImage: 'python:3.11-slim-platform',
        targetRegistry: 'registry.example.com/agents',
        port: 8000,
      },
    };

    const res = await request(app)
      .post('/agent-builder/api/v1/agents')
      .send({
        message: `Build this agent.\n\nCreate an agent from this configuration:\n${JSON.stringify(
          configPayload
        )}`,
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');

    const frames = parseSseDataFrames(res.text);
    const dataFrames = frames.filter((f) => f.json !== undefined).map((f) => f.json as Record<string, unknown>);

    expect(frames[0].rawLine).toBe(': stream-start');
    expect(dataFrames[0]).toMatchObject({ type: 'thread' });
    expect(String(dataFrames[0].threadId)).toMatch(/^thread-[0-9a-f]{32}$/);

    const codeGen = dataFrames.find(
      (f) => Array.isArray(f.namespace) && f.namespace[0] === 'task:code-generator'
    );
    const configGen = dataFrames.find(
      (f) => Array.isArray(f.namespace) && f.namespace[0] === 'task:config-generator'
    );
    expect(codeGen).toBeDefined();
    expect(configGen).toBeDefined();

    const terminal = dataFrames[dataFrames.length - 2];
    const structured = (terminal.data as { model?: { structured_response?: Record<string, unknown> } })
      ?.model?.structured_response;
    expect(structured).toMatchObject({
      status: 'ready',
      zipFile: 'compliance-checker.zip',
      downloadUrl: '/agent-builder/api/v1/agents/downloads/compliance-checker.zip',
    });

    const finalFrame = dataFrames[dataFrames.length - 1];
    expect(finalFrame).toEqual({
      namespace: [],
      data: { '_ParentNotifierMiddleware.after_agent': null },
    });
  });

  it('handles needs_input on vague prompt, then builds ready on follow-up and increments revisions', async () => {
    const app = createApp({ buildSeconds: 0.05 });

    const first = await request(app)
      .post('/agent-builder/api/v1/agents')
      .send({ message: 'build an ask agent' });

    const firstData = parseSseDataFrames(first.text)
      .filter((f) => f.json)
      .map((f) => f.json as Record<string, unknown>);
    const threadId = String(firstData[0].threadId);
    const firstResult = (
      firstData.find((f) => (f.data as { model?: { structured_response?: unknown } })?.model?.structured_response)
        ?.data as { model: { structured_response: { status: string; questions: string[] } } }
    ).model.structured_response;

    expect(firstResult.status).toBe('needs_input');
    expect(firstResult.questions.length).toBeGreaterThanOrEqual(3);

    // Follow-up in same thread -> ready (rev 1)
    const second = await request(app)
      .post('/agent-builder/api/v1/agents')
      .send({ message: 'Internal webhook for compliance JSON', threadId });
    const secondData = parseSseDataFrames(second.text)
      .filter((f) => f.json)
      .map((f) => f.json as Record<string, unknown>);
    const secondTerminal = secondData.find(
      (f) => (f.data as { model?: { structured_response?: unknown } })?.model?.structured_response
    ) as { data: { model: { structured_response: { status: string; zipFile: string; downloadUrl: string } } } };

    expect(secondTerminal.data.model.structured_response.status).toBe('ready');

    // Second build in same thread -> revision 2
    const third = await request(app)
      .post('/agent-builder/api/v1/agents')
      .send({ message: 'Update prompt to include clause citations for legal ops', threadId });
    expect(third.status).toBe(200);

    const listRes = await request(app).get('/agent-builder/api/v1/agents?status=ready');
    expect(listRes.status).toBe(200);
    expect(listRes.body.agents.length).toBe(1);
    expect(listRes.body.agents[0].latestRevision).toBe(2);

    const detailRes = await request(app).get(
      `/agent-builder/api/v1/agents/${listRes.body.agents[0].id}`
    );
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.revisions).toHaveLength(2);
  });

  it('downloads valid Python backend ZIP and rejects unknown or traversal paths with 404', async () => {
    const app = createApp({ buildSeconds: 0.05 });

    const buildRes = await request(app)
      .post('/agent-builder/api/v1/agents')
      .send({
        message:
          'Create an agent from this configuration:\n' +
          JSON.stringify({
            name: 'Triage Bot',
            slug: 'triage-bot',
            description: 'Headless incident triage',
            model: 'example-model',
            language: 'python',
            systemPrompt: 'Triage incidents',
            promptVariables: {},
            tools: [],
            collaboratorAgents: [],
            skills: [],
            containerConfig: { baseImage: 'python:3.11-slim-platform', targetRegistry: 'registry.example.com/agents', port: 8000 },
          }),
      });
    expect(buildRes.status).toBe(200);

    const zipRes = await request(app)
      .get('/agent-builder/api/v1/agents/downloads/triage-bot.zip')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(zipRes.status).toBe(200);
    expect(zipRes.headers['content-type']).toContain('application/zip');

    const zip = await JSZip.loadAsync(zipRes.body as Buffer);
    const fileNames = Object.keys(zip.files);
    expect(fileNames).toContain('AGENTS.md');
    expect(fileNames).toContain('README.md');
    expect(fileNames).toContain('pyproject.toml');
    expect(fileNames).toContain('src/__init__.py');
    expect(fileNames).toContain('src/main.py');
    expect(fileNames).toContain('src/agent.py');
    expect(fileNames).toContain('Dockerfile');
    expect(fileNames).toContain('tests/test_agent.py');
    expect(fileNames).toContain('triage-bot-config/agent.json');
    expect(fileNames).toContain('triage-bot-config/capabilities.json');
    expect(fileNames).not.toContain('index.html');

    const missing = await request(app).get('/agent-builder/api/v1/agents/downloads/missing.zip');
    expect(missing.status).toBe(404);
    expect(missing.body.detail.code).toBe('ARCHIVE_NOT_FOUND');

    const traversal = await request(app).get('/agent-builder/api/v1/agents/downloads/..%2Fsecret.zip');
    expect(traversal.status).toBe(404);
    expect(traversal.body.detail.code).toBe('ARCHIVE_NOT_FOUND');

    const nonZip = await request(app).get('/agent-builder/api/v1/agents/downloads/triage-bot.tar');
    expect(nonZip.status).toBe(404);
  });

  it('ends stalled stream without terminal structured_response', async () => {
    const app = createApp({ buildSeconds: 0.05 });
    const res = await request(app)
      .post('/agent-builder/api/v1/agents')
      .send({ message: 'Please stall mid build to test stream failure' });

    expect(res.status).toBe(200);
    const dataFrames = parseSseDataFrames(res.text)
      .filter((f) => f.json)
      .map((f) => f.json as Record<string, unknown>);
    const hasTerminal = dataFrames.some(
      (f) => (f.data as { model?: { structured_response?: unknown } })?.model?.structured_response
    );
    expect(hasTerminal).toBe(false);
  });

  it('emits heartbeat comments while idle and serves openapi.json', async () => {
    const app = createApp({ buildSeconds: 0.6, heartbeatMs: 25 });
    const res = await request(app)
      .post('/agent-builder/api/v1/agents')
      .send({
        message:
          'Create an agent from this configuration:\n' +
          JSON.stringify({
            name: 'Heartbeat Agent',
            slug: 'heartbeat-agent',
            description: 'Test heartbeat',
            model: 'example-model',
            language: 'python',
            systemPrompt: 'Hello',
            promptVariables: {},
            tools: [],
            collaboratorAgents: [],
            skills: [],
            containerConfig: { baseImage: 'python:3.11-slim-platform', targetRegistry: 'registry.example.com/agents', port: 8000 },
          }),
      });

    expect(res.text).toContain(': heartbeat');

    const openapi = await request(app).get('/agent-builder/openapi.json');
    expect(openapi.status).toBe(200);
    expect(openapi.body.paths['/api/v1/agents'].post.responses['200'].content).toHaveProperty(
      'text/event-stream'
    );
  });
});
