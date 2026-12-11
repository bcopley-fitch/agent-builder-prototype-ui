import crypto from 'node:crypto';
import type { InMemoryStore } from '../store.js';
import type { SseWriter } from './sseWriter.js';
import { generateAgentZip } from './zip.js';

export interface ParsedPrompt {
  brief: string;
  configuration: Record<string, unknown> | null;
  name: string;
  slug: string;
  description: string;
  model: string;
  systemPrompt: string;
  port: number;
  tools: Array<{ id?: string; name: string; mcpServer?: string; scopes?: string[]; risk?: string }>;
  skills: Array<{ id?: string; name: string; instructions?: string }>;
  collaboratorAgents: Array<{
    id?: string;
    slug?: string;
    name: string;
    version?: number;
    endpoint?: string;
  }>;
}

function toKebabSlug(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'custom-agent';
}

export function parseBuilderMessage(message: string): ParsedPrompt {
  const marker = 'Create an agent from this configuration:';
  const markerIdx = message.indexOf(marker);
  let brief = message;
  let config: Record<string, unknown> | null = null;

  if (markerIdx !== -1) {
    brief = message.slice(0, markerIdx).trim();
    const rawJson = message.slice(markerIdx + marker.length).trim();
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        config = parsed as Record<string, unknown>;
      }
    } catch {
      config = null;
    }
  } else {
    const trimmed = message.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          config = parsed as Record<string, unknown>;
        }
      } catch {
        config = null;
      }
    }
  }

  const name =
    typeof config?.name === 'string' && config.name.trim()
      ? config.name.trim()
      : deriveNameFromBrief(brief);

  const slug =
    typeof config?.slug === 'string' && config.slug.trim()
      ? toKebabSlug(config.slug)
      : toKebabSlug(name);

  const description =
    typeof config?.description === 'string' && config.description.trim()
      ? config.description.trim()
      : brief.slice(0, 180) || 'Headless enterprise AI agent service.';

  const model =
    typeof config?.model === 'string' && config.model.trim()
      ? config.model.trim()
      : 'example-model';

  const systemPrompt =
    typeof config?.systemPrompt === 'string' && config.systemPrompt.trim()
      ? config.systemPrompt.trim()
      : brief;

  const containerConfig =
    config?.containerConfig && typeof config.containerConfig === 'object'
      ? (config.containerConfig as Record<string, unknown>)
      : {};
  const port =
    typeof containerConfig.port === 'number' && Number.isFinite(containerConfig.port)
      ? containerConfig.port
      : 8000;

  const tools = Array.isArray(config?.tools) ? config.tools : [];
  const skills = Array.isArray(config?.skills) ? config.skills : [];
  const collaboratorAgents = Array.isArray(config?.collaboratorAgents)
    ? config.collaboratorAgents
    : [];

  return {
    brief,
    configuration: config,
    name,
    slug,
    description,
    model,
    systemPrompt,
    port,
    tools,
    skills,
    collaboratorAgents,
  };
}

function deriveNameFromBrief(brief: string): string {
  const normalized = brief
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return 'Custom Agent';

  let stripped = normalized;
  for (let i = 0; i < 4; i += 1) {
    const next = stripped
      .replace(/^(?:please|help me|i want to|i need to|can you|could you)\s+/i, '')
      .replace(/^(?:build|create|make|design|write|generate|draft|set up|setup|ask)\s+(?:me\s+)?/i, '')
      .replace(/^(?:an?|the)\s+/i, '')
      .replace(/^(?:headless|python|enterprise|new)\s+/i, '')
      .trim();
    if (next === stripped) break;
    stripped = next;
  }

  const roleMatch = stripped.match(
    /^((?:[a-zA-Z0-9-]+\s+){0,3}[a-zA-Z0-9-]+)\s+(agent|service|assistant|bot|responder|reviewer|synthesizer|reconciler|workflow|router|analyzer)\b/i
  );
  const stop = new Set(['a', 'an', 'the', 'for', 'of', 'to', 'in', 'on', 'at', 'by', 'with', 'from', 'into', 'that', 'which']);
  if (roleMatch) {
    const prefix = roleMatch[1].split(/\s+/).filter((w) => w && !stop.has(w.toLowerCase()));
    const combined = [...prefix.slice(-3), roleMatch[2]];
    if (combined.length >= 2) {
      return combined.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    }
  }

  const words = stripped.split(/\s+/).filter((w) => w && !stop.has(w.toLowerCase())).slice(0, 3);
  if (words.length === 0) return 'Custom Agent';
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function wordCount(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export async function runAgentSimulation(params: {
  message: string;
  incomingThreadId?: string;
  store: InMemoryStore;
  sse: SseWriter;
  buildSeconds?: number;
}): Promise<void> {
  const { message, incomingThreadId, store, sse } = params;
  const parsed = parseBuilderMessage(message);

  const threadId =
    incomingThreadId && incomingThreadId.trim()
      ? incomingThreadId.trim()
      : `thread-${crypto.randomBytes(16).toString('hex')}`;

  const existingThread = store.getThread(threadId);
  const triggerTarget = `${parsed.brief} ${parsed.name} ${parsed.description}`.toLowerCase();

  const hasStall = /\bstall\b/.test(triggerTarget);
  const hasFail = /\bfail\b/.test(triggerTarget);
  const hasAsk = /\bask\b/.test(triggerTarget);
  const isVague =
    !parsed.configuration &&
    !existingThread?.awaitingInput &&
    (hasAsk || (!existingThread?.agentId && wordCount(parsed.brief) < 12));

  const buildSeconds = params.buildSeconds ?? Number(process.env.BUILD_SECONDS ?? 25);
  const stepDelayMs = Math.max(10, Math.round((buildSeconds * 1000) / 8));

  sse.writeComment('stream-start');
  if (sse.isClosed()) return;

  sse.writeData({
    type: 'thread',
    threadId,
    message: existingThread ? 'Continuing existing thread' : 'Thread initialized',
  });

  if (hasStall) {
    sse.writeData({
      namespace: [],
      data: { model: { status: 'resolving_inputs', message: 'Starting build pipeline' } },
    });
    await delay(Math.min(120, stepDelayMs));
    // Intentionally end without emitting a terminal structured_response frame
    sse.close();
    return;
  }

  if (isVague) {
    await delay(Math.min(180, stepDelayMs));
    if (sse.isClosed()) return;

    sse.writeData({
      namespace: [],
      data: {
        model: {
          status: 'understanding',
          message: 'Reviewing agent requirements and identifying missing constraints',
        },
      },
    });

    await delay(Math.min(180, stepDelayMs));
    if (sse.isClosed()) return;

    const questions = [
      'Who is the primary consumer of this headless agent API (internal microservice, batch pipeline, or ops workflow)?',
      'What structured JSON output format and latency target should the /invoke endpoint guarantee?',
      'Which strict boundaries or off-limits actions must the agent refuse or escalate?',
      'Which external tools or data sources (web search, file reader, or internal records) should it request?',
    ];

    store.saveThread({
      threadId,
      agentId: existingThread?.agentId ?? null,
      awaitingInput: true,
      lastPrompt: parsed.brief,
      revisionCounter: existingThread?.revisionCounter ?? 0,
    });

    sse.writeData({
      namespace: [],
      data: {
        model: {
          structured_response: {
            status: 'needs_input',
            message: 'Please clarify a few operational details before generating the agent container.',
            questions,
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
    return;
  }

  // Clear awaitingInput flag now that we are proceeding with a build
  store.saveThread({
    threadId,
    agentId: existingThread?.agentId ?? null,
    awaitingInput: false,
    lastPrompt: parsed.brief,
    revisionCounter: existingThread?.revisionCounter ?? 0,
  });

  if (hasFail) {
    const failFrames: Array<{ namespace: string[]; data: Record<string, unknown> }> = [
      {
        namespace: [],
        data: { model: { status: 'resolving_inputs', message: 'Resolving pinned components' } },
      },
      {
        namespace: ['task:code-generator'],
        data: { model: { status: 'generating_code', message: 'Generating service skeleton' } },
      },
      {
        namespace: [],
        data: { model: { status: 'validating', message: 'Validating container build policy' } },
      },
    ];

    for (const frame of failFrames) {
      await delay(Math.min(200, stepDelayMs));
      if (sse.isClosed()) return;
      sse.writeData(frame);
    }

    store.recordBuild({
      threadId,
      name: parsed.name,
      slug: parsed.slug,
      description: parsed.description,
      status: 'failed',
      message: 'Build failed during policy validation: requested configuration triggered a simulated failure.',
      zipFile: null,
      downloadUrl: null,
      configuration: parsed.configuration,
    });

    sse.writeData({
      namespace: [],
      data: {
        model: {
          structured_response: {
            status: 'failed',
            message:
              'Build failed during policy validation: requested configuration triggered a simulated failure.',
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
    return;
  }

  // Full deterministic build sequence
  const progressFrames: Array<{ namespace: string[]; data: Record<string, unknown> }> = [
    {
      namespace: [],
      data: {
        model: {
          status: 'resolving_inputs',
          message: 'Resolving inputs and pinned Component Hub dependencies',
        },
      },
    },
    {
      namespace: [],
      data: {
        model: {
          status: 'understanding',
          message: 'Verifying runtime profile and capability scopes',
        },
      },
    },
    {
      namespace: ['task:code-generator'],
      data: {
        model: {
          status: 'generating_code',
          message: 'Generating FastAPI headless agent service and runner modules',
        },
      },
    },
    {
      namespace: ['task:config-generator'],
      data: {
        model: {
          status: 'generating_config',
          message: 'Generating container manifest and capability declarations',
        },
      },
    },
    {
      namespace: [],
      data: {
        model: {
          status: 'validating',
          message: 'Validating service schema, port bindings, and tool scopes',
        },
      },
    },
    {
      namespace: ['task:container-builder'],
      data: {
        model: {
          status: 'building_image',
          message: 'Building Python slim container image layers',
        },
      },
    },
    {
      namespace: ['task:image-publisher'],
      data: {
        model: {
          status: 'publishing_image',
          message: 'Publishing container image digest to registry',
        },
      },
    },
    {
      namespace: ['task:packager'],
      data: {
        archive: {
          status: 'packaging',
          message: 'Packaging traceable source archive',
        },
      },
    },
  ];

  for (const frame of progressFrames) {
    await delay(stepDelayMs);
    if (sse.isClosed()) return;
    sse.writeData(frame);
  }

  const zipFilename = `${parsed.slug}.zip`;
  const downloadUrl = `/agent-builder/api/v1/agents/downloads/${zipFilename}`;

  const effectiveConfig = parsed.configuration ?? {
    name: parsed.name,
    slug: parsed.slug,
    description: parsed.description,
    model: parsed.model,
    language: 'python',
    systemPrompt: parsed.systemPrompt,
    promptVariables: {},
    tools: parsed.tools,
    collaboratorAgents: parsed.collaboratorAgents,
    skills: parsed.skills,
    containerConfig: {
      baseImage: 'python:3.11-slim-platform',
      targetRegistry: 'registry.example.com/agents',
      port: parsed.port,
    },
  };

  const zipBuffer = await generateAgentZip({
    name: parsed.name,
    slug: parsed.slug,
    description: parsed.description,
    model: parsed.model,
    systemPrompt: parsed.systemPrompt,
    port: parsed.port,
    tools: parsed.tools,
    skills: parsed.skills,
    collaboratorAgents: parsed.collaboratorAgents,
    configuration: effectiveConfig,
  });

  store.saveArchive(zipFilename, zipBuffer);

  const { revision } = store.recordBuild({
    threadId,
    name: parsed.name,
    slug: parsed.slug,
    description: parsed.description,
    status: 'ready',
    message: `Agent "${parsed.name}" built and packaged as revision.`,
    zipFile: zipFilename,
    downloadUrl,
    configuration: effectiveConfig,
  });

  if (sse.isClosed()) return;

  sse.writeData({
    namespace: [],
    data: {
      model: {
        structured_response: {
          status: 'ready',
          message: `Agent "${parsed.name}" built and packaged cleanly (revision ${revision}).`,
          questions: [],
          zipFile: zipFilename,
          downloadUrl,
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
