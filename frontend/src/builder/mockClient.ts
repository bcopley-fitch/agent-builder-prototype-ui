import type { MockTransport } from './config';
import type { BuildEvent, BuildStage, BuilderClient } from './types';
import { createAgentZipBlob } from './zipBlob';

export interface MockClientOptions {
  transport?: MockTransport;
  tickMs?: number;
}

interface ParsedMockInput {
  brief: string;
  name: string;
  slug: string;
  description: string;
  model: string;
  systemPrompt: string;
  port: number;
  tools: Array<{ id?: string; name: string; mcpServer?: string; scopes?: string[]; risk?: string }>;
  skills: Array<{ id?: string; name: string; instructions?: string }>;
  collaboratorAgents: Array<{ id?: string; slug?: string; name: string; version?: number; endpoint?: string }>;
  configuration: Record<string, unknown>;
  registry: string;
  hasFullConfig: boolean;
}

function parseMockInput(message: string): ParsedMockInput {
  const marker = 'Create an agent from this configuration:';
  const idx = message.indexOf(marker);
  let brief = message;
  let config: Record<string, unknown> | null = null;

  if (idx !== -1) {
    brief = message.slice(0, idx).trim();
    try {
      const parsed = JSON.parse(message.slice(idx + marker.length).trim());
      if (parsed && typeof parsed === 'object') config = parsed as Record<string, unknown>;
    } catch {
      config = null;
    }
  }

  const name = typeof config?.name === 'string' && config.name.trim() ? config.name.trim() : 'Sample Agent';
  const slug =
    typeof config?.slug === 'string' && config.slug.trim()
      ? config.slug.trim()
      : name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'custom-agent';

  const containerConfig =
    config?.containerConfig && typeof config.containerConfig === 'object'
      ? (config.containerConfig as Record<string, unknown>)
      : {};
  const registry =
    typeof containerConfig.targetRegistry === 'string' && containerConfig.targetRegistry.trim()
      ? containerConfig.targetRegistry.trim()
      : 'registry.example.com/agents';
  const port =
    typeof containerConfig.port === 'number' && Number.isFinite(containerConfig.port)
      ? containerConfig.port
      : 8000;

  return {
    brief,
    name,
    slug,
    description:
      typeof config?.description === 'string' && config.description.trim()
        ? config.description.trim()
        : brief.slice(0, 180) || 'Headless enterprise AI agent service.',
    model:
      typeof config?.model === 'string' && config.model.trim()
        ? config.model.trim()
        : 'example-model',
    systemPrompt:
      typeof config?.systemPrompt === 'string' && config.systemPrompt.trim()
        ? config.systemPrompt.trim()
        : brief,
    port,
    tools: Array.isArray(config?.tools) ? config.tools : [],
    skills: Array.isArray(config?.skills) ? config.skills : [],
    collaboratorAgents: Array.isArray(config?.collaboratorAgents) ? config.collaboratorAgents : [],
    configuration: config ?? { name, slug, language: 'python' },
    registry,
    hasFullConfig: Boolean(config),
  };
}

function buildMockDownloadUrl(parsed: ParsedMockInput): string {
  const zipFile = `${parsed.slug}.zip`;
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined') {
    const blob = createAgentZipBlob({
      name: parsed.name,
      slug: parsed.slug,
      description: parsed.description,
      model: parsed.model,
      systemPrompt: parsed.systemPrompt,
      port: parsed.port,
      tools: parsed.tools,
      skills: parsed.skills,
      collaboratorAgents: parsed.collaboratorAgents,
      configuration: parsed.configuration,
    });
    return URL.createObjectURL(blob);
  }
  return `/agent-builder/api/v1/agents/downloads/${zipFile}`;
}

function sleep(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function mapDurablePhaseToStage(phase: string): BuildStage {
  switch (phase) {
    case 'resolve_inputs':
      return 'resolving_inputs';
    case 'codegen':
      return 'generating_code';
    case 'validate':
      return 'validating';
    case 'docker_build':
      return 'building_image';
    case 'image_push':
      return 'publishing_image';
    default:
      return 'queued';
  }
}

function pseudoDigest(slug: string, revision: number): string {
  let hash = 2166136261;
  const input = `${slug}:rev-${revision}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `sha256:${hex}9c41f7a2b83e10d5a4f8e2c1b09438ab21`;
}

export function createMockBuilderClient(options: MockClientOptions = {}): BuilderClient {
  const transport = options.transport ?? 'stream';
  // ~25s across 10 steps in normal UI mode
  const tickMs = options.tickMs ?? 2500;

  const threadRevisions = new Map<string, number>();
  const threadPendingInput = new Map<string, boolean>();
  const durableRuns = new Map<
    string,
    {
      parsed: ParsedMockInput;
      threadId: string;
      revision: number;
      droppedOnce: boolean;
      cancelled: boolean;
    }
  >();

  const emitReadyBuild = async (
    parsed: ParsedMockInput,
    threadId: string,
    revision: number,
    onEvent: (e: BuildEvent) => void,
    signal: AbortSignal
  ) => {
    const stages: Array<{ stage: BuildStage; frame: Record<string, unknown> }> = [
      { stage: 'queued', frame: { namespace: [], data: { model: { status: 'queued' } } } },
      {
        stage: 'resolving_inputs',
        frame: { namespace: [], data: { model: { status: 'resolving_inputs' } } },
      },
      {
        stage: 'understanding',
        frame: { namespace: [], data: { model: { status: 'understanding' } } },
      },
      {
        stage: 'generating_code',
        frame: { namespace: ['task:code-generator'], data: { model: { status: 'generating_code' } } },
      },
      {
        stage: 'generating_config',
        frame: {
          namespace: ['task:config-generator'],
          data: { model: { status: 'generating_config' } },
        },
      },
      { stage: 'validating', frame: { namespace: [], data: { model: { status: 'validating' } } } },
      {
        stage: 'building_image',
        frame: {
          namespace: ['task:container-builder'],
          data: { model: { status: 'building_image' } },
        },
      },
      {
        stage: 'publishing_image',
        frame: {
          namespace: ['task:image-publisher'],
          data: { model: { status: 'publishing_image' } },
        },
      },
      {
        stage: 'packaging',
        frame: { namespace: ['task:packager'], data: { archive: { status: 'packaging' } } },
      },
      { stage: 'finalizing', frame: { namespace: [], data: { model: { status: 'finalizing' } } } },
    ];

    for (let i = 0; i < stages.length; i += 1) {
      const ok = await sleep(tickMs, signal);
      if (!ok) return;
      onEvent({ type: 'stage', stage: stages[i].stage });
      onEvent({ type: 'frame', raw: stages[i].frame });
      if (i % 3 === 1) {
        onEvent({ type: 'heartbeat' });
      }
    }

    const zipFile = `${parsed.slug}.zip`;
    const downloadUrl = buildMockDownloadUrl(parsed);
    const imageUri = `${parsed.registry}/${parsed.slug}:rev-${revision}`;
    const digest = pseudoDigest(parsed.slug, revision);

    onEvent({ type: 'stage', stage: 'done' });
    const terminalFrame = {
      namespace: [],
      data: {
        model: {
          structured_response: {
            status: 'ready',
            message: `Built ${parsed.name} (revision ${revision}) as a deployable container image.`,
            questions: [],
            zipFile,
            downloadUrl,
            imageUri,
            digest,
          },
        },
      },
    };
    onEvent({ type: 'frame', raw: terminalFrame });
    onEvent({
      type: 'result',
      result: {
        status: 'ready',
        message: `Built ${parsed.name} (revision ${revision}) as a deployable container image.`,
        questions: [],
        zipFile,
        downloadUrl,
        imageUri,
        digest,
      },
    });
  };

  return {
    async send(req, onEvent, signal) {
      const parsed = parseMockInput(req.message);
      const threadId = req.threadId || `thread-mock-${Math.random().toString(16).slice(2, 14)}`;
      onEvent({ type: 'thread', threadId });
      onEvent({ type: 'frame', raw: { type: 'thread', threadId, message: 'Mock thread ready' } });

      const triggerText = `${parsed.brief} ${parsed.name}`.toLowerCase();
      const wordCount = parsed.brief.trim().split(/\s+/).filter(Boolean).length;
      const awaiting = threadPendingInput.get(threadId) === true;

      if (/\bfail\b/.test(triggerText)) {
        onEvent({ type: 'stage', stage: 'queued' });
        const ok1 = await sleep(Math.min(700, tickMs), signal);
        if (!ok1) return;
        onEvent({ type: 'stage', stage: 'validating' });
        const ok2 = await sleep(Math.min(700, tickMs), signal);
        if (!ok2) return;
        onEvent({
          type: 'result',
          result: {
            status: 'failed',
            message: 'Simulated build failure: policy check rejected configuration.',
            questions: [],
            zipFile: null,
            downloadUrl: null,
          },
        });
        return;
      }

      if (!parsed.hasFullConfig && !awaiting && (/\bask\b/.test(triggerText) || wordCount < 12)) {
        onEvent({ type: 'stage', stage: 'understanding' });
        const ok = await sleep(Math.min(600, tickMs), signal);
        if (!ok) return;
        threadPendingInput.set(threadId, true);
        onEvent({
          type: 'result',
          result: {
            status: 'needs_input',
            message: 'Help me lock down a few operational details before writing the specification.',
            questions: [
              'What primary business task should this headless agent perform on each API call?',
              'Who or what downstream service consumes the output?',
              'What output format (JSON schema, summary brief, or alert payload) should it emit?',
              'What strict boundaries or prohibited actions must it enforce?',
            ],
            zipFile: null,
            downloadUrl: null,
          },
        });
        return;
      }

      threadPendingInput.set(threadId, false);
      const nextRev = (threadRevisions.get(threadId) ?? 0) + 1;
      threadRevisions.set(threadId, nextRev);

      if (transport === 'stream') {
        await emitReadyBuild(parsed, threadId, nextRev, onEvent, signal);
        return;
      }

      // Durable mock transport: 202 accepted, event cursors, simulated disconnect mid-build, resume & cancel
      const agentId = `agent-${parsed.slug}`;
      const buildId = `build-${Date.now().toString(36)}-${nextRev}`;
      durableRuns.set(buildId, {
        parsed,
        threadId,
        revision: nextRev,
        droppedOnce: false,
        cancelled: false,
      });

      onEvent({ type: 'accepted', agentId, revision: nextRev, buildId });
      onEvent({
        type: 'frame',
        eventId: 'evt-1',
        raw: { status: 202, agentId, revision: nextRev, buildId, phase: 'queued' },
      });
      onEvent({ type: 'stage', stage: 'queued' });

      const preDropPhases = ['resolve_inputs', 'codegen', 'validate'];
      for (let i = 0; i < preDropPhases.length; i += 1) {
        const ok = await sleep(tickMs, signal);
        const state = durableRuns.get(buildId);
        if (!ok || !state) return;
        if (state.cancelled) {
          onEvent({
            type: 'error',
            code: 'CANCELLED',
            message: 'Build cancelled.',
            status: null,
          });
          return;
        }
        const phase = preDropPhases[i];
        const eventId = `evt-${i + 2}`;
        onEvent({ type: 'stage', stage: mapDurablePhaseToStage(phase) });
        onEvent({
          type: 'frame',
          eventId,
          raw: { event: 'progress', phase, message: `Durable phase: ${phase}` },
        });
      }

      // Simulate transient connection drop mid-build so UI exercises Reconnecting + resume()
      const state = durableRuns.get(buildId);
      if (state && !state.droppedOnce) {
        state.droppedOnce = true;
        onEvent({
          type: 'error',
          code: 'CONNECTION_DROPPED',
          message: 'Connection interrupted mid-build. Reconnecting from last event cursor...',
          status: null,
        });
      }
    },

    async resume(buildId, lastEventId, onEvent, signal) {
      const state = durableRuns.get(buildId);
      if (!state) {
        onEvent({
          type: 'error',
          code: 'CURSOR_EXPIRED',
          message: 'Build cursor expired; unable to resume.',
          status: 410,
        });
        return;
      }

      const postDropPhases: Array<{ phase: string; stage: BuildStage; id: string }> = [
        { phase: 'generating_config', stage: 'generating_config', id: 'evt-5' },
        { phase: 'docker_build', stage: 'building_image', id: 'evt-6' },
        { phase: 'image_push', stage: 'publishing_image', id: 'evt-7' },
        { phase: 'packaging', stage: 'packaging', id: 'evt-8' },
      ];

      const startIndex = lastEventId === 'evt-6' ? 2 : lastEventId === 'evt-5' ? 1 : 0;

      for (let i = startIndex; i < postDropPhases.length; i += 1) {
        const ok = await sleep(tickMs, signal);
        if (!ok) return;
        if (state.cancelled) {
          onEvent({
            type: 'error',
            code: 'CANCELLED',
            message: 'Build cancelled.',
            status: null,
          });
          return;
        }
        const step = postDropPhases[i];
        onEvent({ type: 'stage', stage: step.stage });
        onEvent({
          type: 'frame',
          eventId: step.id,
          raw: { event: 'progress', phase: step.phase, resumedFrom: lastEventId },
        });
        if (i === 1) onEvent({ type: 'heartbeat' });
      }

      const okEnd = await sleep(Math.min(900, tickMs), signal);
      if (!okEnd) return;
      if (state.cancelled) {
        onEvent({
          type: 'error',
          code: 'CANCELLED',
          message: 'Build cancelled.',
          status: null,
        });
        return;
      }

      const zipFile = `${state.parsed.slug}.zip`;
      const downloadUrl = buildMockDownloadUrl(state.parsed);
      const imageUri = `${state.parsed.registry}/${state.parsed.slug}:rev-${state.revision}`;
      const digest = pseudoDigest(state.parsed.slug, state.revision);

      onEvent({ type: 'stage', stage: 'done' });
      onEvent({
        type: 'frame',
        eventId: 'evt-9',
        raw: { event: 'status', phase: 'succeeded', imageUri, digest },
      });
      onEvent({
        type: 'result',
        result: {
          status: 'ready',
          message: `Built ${state.parsed.name} (revision ${state.revision}) cleanly after resume.`,
          questions: [],
          zipFile,
          downloadUrl,
          imageUri,
          digest,
        },
      });
    },

    async cancel(buildId) {
      const state = durableRuns.get(buildId);
      if (state) {
        state.cancelled = true;
      }
      await new Promise((resolve) => setTimeout(resolve, 450));
    },
  };
}
