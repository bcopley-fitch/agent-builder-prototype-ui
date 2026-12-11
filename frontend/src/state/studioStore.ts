import { create } from 'zustand';
import {
  createBuilderClient,
  type AgentSpec,
  type BuildEvent,
  type BuildResult,
  type BuildStage,
  type CollaboratorAgentSpec,
  type PromptTemplateSpec,
  type SkillSpec,
  type ToolSpec,
} from '../builder/client';
import { compileSpec, deriveAgentName, extractPromptVariables, toKebabSlug } from '../builder/compileSpec';
import { BUILDER_MODE, MOCK_TRANSPORT, type BuilderMode, type MockTransport } from '../builder/config';
import { createInitialSpec, type StarterExample } from '../builder/fixtures';
import type { HubCatalogItem } from '../hub/catalog';
import { computeHubSuggestions, type HubSuggestion } from '../hub/suggestions';

export type ThemeMode = 'dark' | 'light';
export type StudioView = 'authoring' | 'review' | 'build';
export type LifecycleState = 'in_process' | 'building' | 'built' | 'failed';
export type BuildState =
  | 'empty'
  | 'streaming'
  | 'needs_input'
  | 'ready'
  | 'failed'
  | 'timeout'
  | 'cancelling'
  | 'cancelled';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export interface ClarifyingCard {
  id: string;
  field: 'task' | 'audience' | 'outputs' | 'boundaries' | 'tools';
  question: string;
  options: string[];
  selectedOption: string;
  customText: string;
}

export interface RawFrameEntry {
  ts: string;
  eventId?: string;
  raw: unknown;
}

export interface SpecDiffItem {
  label: string;
  detail: string;
}

function cloneSpec(spec: AgentSpec): AgentSpec {
  return JSON.parse(JSON.stringify(spec)) as AgentSpec;
}

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

function classifyQuestionField(
  question: string,
  fallbackIndex: number
): ClarifyingCard['field'] {
  const lower = question.toLowerCase();
  if (/\b(consumer|audience|who|downstream|caller|pipeline)\b/.test(lower)) return 'audience';
  if (/\b(output|format|json|schema|latency|emit|return)\b/.test(lower)) return 'outputs';
  if (/\b(boundar|prohibit|refuse|escalat|off-limits|strict|approval)\b/.test(lower)) return 'boundaries';
  if (/\b(tool|data source|connector|web search|file reader|lookup)\b/.test(lower)) return 'tools';
  if (/\b(task|objective|goal|perform)\b/.test(lower)) return 'task';
  const order: ClarifyingCard['field'][] = ['task', 'audience', 'outputs', 'boundaries', 'tools'];
  return order[fallbackIndex % order.length];
}

function buildClarifyingCards(rawQuestions: string[], basePrompt: string): ClarifyingCard[] {
  const cleanBrief = basePrompt.trim().replace(/\s+/g, ' ');
  const briefLabel = cleanBrief.length > 90 ? `${cleanBrief.slice(0, 87)}...` : cleanBrief;
  const derivedLabel = deriveAgentName(cleanBrief);

  const optionsByField: Record<
    ClarifyingCard['field'],
    { defaultQ: string; options: string[] }
  > = {
    task: {
      defaultQ: 'Confirm or narrow the primary task for this agent:',
      options: cleanBrief
        ? [
            `Use prompt goal: "${briefLabel}"`,
            `${derivedLabel} · single request-response API lookup`,
            `${derivedLabel} · multi-step workflow with enrichment`,
          ]
        : [
            'Single request-response API lookup',
            'Analyze payloads and return structured JSON',
            'Validate compliance against policy rules',
          ],
    },
    audience: {
      defaultQ: 'Who or what downstream system consumes the agent API?',
      options: [
        'Internal microservice webhook',
        'Operations triage pipeline',
        'Scheduled batch reporting job',
      ],
    },
    outputs: {
      defaultQ: 'What structured JSON output format and latency target should /invoke guarantee?',
      options: [
        'Strict JSON response (< 2s low-latency lookup)',
        'Structured JSON summary with source citations (< 5s)',
        'Batch JSON report payload with confidence flags',
      ],
    },
    boundaries: {
      defaultQ: 'What operational boundaries must the agent enforce?',
      options: [
        'Read-only analysis; never mutate external state',
        'Escalate high-risk actions for human approval',
        'Cite only tool-verified data; never fabricate',
      ],
    },
    tools: {
      defaultQ: 'Which external tools or data sources should this agent request?',
      options: [
        'Enterprise Web Search for live external data',
        'Enterprise Data Lookup for internal records',
        'No external tools needed right now',
      ],
    },
  };

  const questionsToRender =
    rawQuestions.length > 0
      ? rawQuestions
      : [
          optionsByField.task.defaultQ,
          optionsByField.audience.defaultQ,
          optionsByField.outputs.defaultQ,
          optionsByField.boundaries.defaultQ,
        ];

  return questionsToRender.map((qText, idx) => {
    const field = classifyQuestionField(qText, idx);
    const preset = optionsByField[field];
    return {
      id: `clarify-${idx + 1}-${Date.now()}`,
      field,
      question: qText || preset.defaultQ,
      options: preset.options,
      selectedOption: preset.options[0],
      customText: '',
    };
  });
}

function syncVariables(promptText: string, existing: Record<string, string>): Record<string, string> {
  const keys = extractPromptVariables(promptText);
  const next: Record<string, string> = {};
  for (const key of keys) {
    next[key] = existing[key] ?? '';
  }
  return next;
}

function collectSelectedHubIds(spec: AgentSpec): string[] {
  return [
    ...spec.tools.map((t) => t.id),
    ...spec.skills.map((s) => s.id),
    ...spec.collaboratorAgents.map((a) => a.id),
    ...spec.prompts.map((p) => p.id),
  ];
}

export function computeSpecDiff(prev: AgentSpec | null, curr: AgentSpec): SpecDiffItem[] {
  if (!prev) return [];
  const diffs: SpecDiffItem[] = [];
  if (prev.name !== curr.name) diffs.push({ label: 'Name', detail: `${prev.name || '—'} → ${curr.name || '—'}` });
  if (prev.slug !== curr.slug) diffs.push({ label: 'Slug', detail: `${prev.slug} → ${curr.slug}` });
  if (prev.description !== curr.description) diffs.push({ label: 'Description', detail: 'Updated agent description' });
  if (prev.model !== curr.model) diffs.push({ label: 'Model', detail: `${prev.model} → ${curr.model}` });
  if (prev.runtimeProfile !== curr.runtimeProfile) {
    diffs.push({ label: 'Runtime profile', detail: `${prev.runtimeProfile} → ${curr.runtimeProfile}` });
  }
  if (prev.port !== curr.port) diffs.push({ label: 'Container port', detail: `${prev.port} → ${curr.port}` });
  if (prev.targetRegistry !== curr.targetRegistry) {
    diffs.push({ label: 'Target registry', detail: `${prev.targetRegistry} → ${curr.targetRegistry}` });
  }
  if (prev.systemPrompt !== curr.systemPrompt) diffs.push({ label: 'Instructions', detail: 'System prompt updated' });
  if (JSON.stringify(prev.intent) !== JSON.stringify(curr.intent)) {
    diffs.push({ label: 'Intent', detail: 'Task, audience, outputs, or boundaries modified' });
  }
  if (JSON.stringify(prev.tools) !== JSON.stringify(curr.tools)) {
    diffs.push({ label: 'Tools', detail: `${prev.tools.length} → ${curr.tools.length} configured tools` });
  }
  if (JSON.stringify(prev.skills) !== JSON.stringify(curr.skills)) {
    diffs.push({ label: 'Skills', detail: `${prev.skills.length} → ${curr.skills.length} configured skills` });
  }
  if (JSON.stringify(prev.collaboratorAgents) !== JSON.stringify(curr.collaboratorAgents)) {
    diffs.push({
      label: 'Helper agents',
      detail: `${prev.collaboratorAgents.length} → ${curr.collaboratorAgents.length} collaborator agents`,
    });
  }
  if (JSON.stringify(prev.prompts) !== JSON.stringify(curr.prompts)) {
    diffs.push({ label: 'Prompts', detail: `${prev.prompts.length} → ${curr.prompts.length} prompt templates` });
  }
  if (JSON.stringify(prev.workflow) !== JSON.stringify(curr.workflow)) {
    diffs.push({ label: 'Workflow', detail: 'Workflow contracts, rules, subagents, or budgets updated' });
  }
  if (JSON.stringify(prev.publication) !== JSON.stringify(curr.publication)) {
    diffs.push({ label: 'Source publication', detail: `${prev.publication.mode} → ${curr.publication.mode}` });
  }
  return diffs;
}

let activeAbortController: AbortController | null = null;
let elapsedTimerHandle: ReturnType<typeof setInterval> | null = null;

function stopElapsedTimer() {
  if (elapsedTimerHandle) {
    clearInterval(elapsedTimerHandle);
    elapsedTimerHandle = null;
  }
}

interface StudioState {
  theme: ThemeMode;
  builderMode: BuilderMode;
  mockTransport: MockTransport;
  simulatorUnreachable: boolean;
  bannerDismissed: boolean;
  view: StudioView;

  spec: AgentSpec;
  slugManuallyEdited: boolean;
  lastBuiltSpec: AgentSpec | null;
  revision: number;
  lifecycle: LifecycleState;
  threadId: string | null;

  messages: ChatMessage[];
  clarifyingCards: ClarifyingCard[];
  conversationBusy: boolean;
  suggestions: HubSuggestion[];
  wiredIds: string[];
  dismissedIds: string[];
  touchedSections: Record<string, number>;

  buildState: BuildState;
  currentStage: BuildStage | null;
  completedStages: BuildStage[];
  elapsedSeconds: number;
  reconnecting: boolean;
  activeBuildId: string | null;
  lastEventId: string | null;
  buildResult: BuildResult | null;
  buildError: { code: string; message: string; status: number | null } | null;
  midBuildQuestions: string[];
  rawFrames: RawFrameEntry[];

  hubDrawerOpen: boolean;
  developerOpen: boolean;
  showFineGrainPanel: boolean;
  activeChatTopic: string | null;

  toggleTheme: () => void;
  setBuilderMode: (mode: BuilderMode) => void;
  setMockTransport: (transport: MockTransport) => void;
  switchToMockFromBanner: () => void;
  dismissBanner: () => void;
  setView: (view: StudioView) => void;
  setHubDrawerOpen: (open: boolean) => void;
  setDeveloperOpen: (open: boolean) => void;
  setShowFineGrainPanel: (open: boolean) => void;
  toggleFineGrainPanel: () => void;
  setActiveChatTopic: (topic: string | null) => void;

  updateSpec: (updater: (draft: AgentSpec) => AgentSpec, touchedSection?: string) => void;
  updateName: (name: string) => void;
  updateSlug: (slug: string) => void;
  updateInstructions: (systemPrompt: string) => void;
  discardDraftChanges: () => void;

  applyStarter: (starter: StarterExample) => void;
  submitConversationPrompt: (text: string) => Promise<void>;
  selectClarifyOption: (cardId: string, option: string) => void;
  setClarifyCustomText: (cardId: string, text: string) => void;
  submitClarifyingAnswers: (acceptSuggestionsOnly?: boolean) => Promise<void>;

  addHubComponent: (item: HubCatalogItem, pinnedVersion: string) => void;
  dismissSuggestion: (itemId: string) => void;

  startBuild: () => Promise<void>;
  answerMidBuildQuestions: (answersText: string) => Promise<void>;
  cancelBuild: () => Promise<void>;
  resetForAnotherChange: () => void;
  resetStudio: () => void;
  goBack: () => Promise<void>;
}

applyThemeToDocument('dark');

export const useStudioStore = create<StudioState>((set, get) => ({
  theme: 'dark',
  builderMode: BUILDER_MODE,
  mockTransport: MOCK_TRANSPORT,
  simulatorUnreachable: false,
  bannerDismissed: false,
  view: 'authoring',

  spec: createInitialSpec(),
  slugManuallyEdited: false,
  lastBuiltSpec: null,
  revision: 0,
  lifecycle: 'in_process',
  threadId: null,

  messages: [],
  clarifyingCards: [],
  conversationBusy: false,
  suggestions: [],
  wiredIds: [],
  dismissedIds: [],
  touchedSections: {},

  buildState: 'empty',
  currentStage: null,
  completedStages: [],
  elapsedSeconds: 0,
  reconnecting: false,
  activeBuildId: null,
  lastEventId: null,
  buildResult: null,
  buildError: null,
  midBuildQuestions: [],
  rawFrames: [],

  hubDrawerOpen: false,
  developerOpen: false,
  showFineGrainPanel: false,
  activeChatTopic: null,

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeToDocument(next);
    set({ theme: next });
  },

  setBuilderMode: (mode) => {
    set({
      builderMode: mode,
      simulatorUnreachable: mode === 'mock' ? false : get().simulatorUnreachable,
    });
  },

  setMockTransport: (transport) => {
    set({ mockTransport: transport });
  },

  switchToMockFromBanner: () => {
    set({
      builderMode: 'mock',
      simulatorUnreachable: false,
      bannerDismissed: true,
    });
  },

  dismissBanner: () => set({ bannerDismissed: true }),

  setView: (view) => set({ view }),

  setHubDrawerOpen: (open) => set({ hubDrawerOpen: open }),

  setDeveloperOpen: (open) => set({ developerOpen: open }),

  setShowFineGrainPanel: (open) => set({ showFineGrainPanel: open }),

  toggleFineGrainPanel: () => set({ showFineGrainPanel: !get().showFineGrainPanel }),

  setActiveChatTopic: (topic) => set({ activeChatTopic: topic }),

  updateSpec: (updater, touchedSection) => {
    const next = updater(cloneSpec(get().spec));
    const touched = touchedSection
      ? { ...get().touchedSections, [touchedSection]: Date.now() }
      : get().touchedSections;
    set({ spec: next, touchedSections: touched });
  },

  updateName: (name) => {
    const state = get();
    const next = cloneSpec(state.spec);
    next.name = name;
    if (!state.slugManuallyEdited) {
      next.slug = toKebabSlug(name);
    }
    set({ spec: next });
  },

  updateSlug: (slug) => {
    const next = cloneSpec(get().spec);
    next.slug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    set({ spec: next, slugManuallyEdited: true });
  },

  updateInstructions: (systemPrompt) => {
    const next = cloneSpec(get().spec);
    next.systemPrompt = systemPrompt;
    next.promptVariables = syncVariables(systemPrompt, next.promptVariables);
    set({ spec: next });
  },

  discardDraftChanges: () => {
    const { lastBuiltSpec } = get();
    if (!lastBuiltSpec) return;
    set({
      spec: cloneSpec(lastBuiltSpec),
      slugManuallyEdited: true,
      touchedSections: { basics: Date.now(), instructions: Date.now() },
    });
  },

  applyStarter: (starter) => {
    const base = createInitialSpec();
    const merged: AgentSpec = {
      ...base,
      ...starter.seedSpec,
      intent: { ...base.intent, ...(starter.seedSpec.intent ?? {}) },
      promptVariables: { ...(starter.seedSpec.promptVariables ?? {}) },
    };
    const suggestions = computeHubSuggestions(
      `${starter.prompt} ${merged.intent.businessTask}`,
      collectSelectedHubIds(merged)
    );

    set({
      spec: merged,
      slugManuallyEdited: false,
      messages: [
        { id: `u-${Date.now()}`, role: 'user', text: starter.prompt },
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: `I drafted a reviewable specification for "${merged.name}". Review the intent, instructions, and suggested Component Hub capabilities before building.`,
        },
      ],
      clarifyingCards: [],
      suggestions,
      wiredIds: [],
      dismissedIds: [],
      activeChatTopic: null,
      touchedSections: {
        intent: Date.now(),
        basics: Date.now(),
        instructions: Date.now(),
      },
    });
  },

  submitConversationPrompt: async (rawText) => {
    const text = rawText.trim();
    if (!text || get().conversationBusy) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    const existingMessages = get().messages;
    set({ messages: [...existingMessages, userMsg], conversationBusy: true });

    const words = text.split(/\s+/).filter(Boolean).length;
    const isInitialTurn = existingMessages.length === 0;
    const triggersAsk = isInitialTurn && (words < 12 || /\bask\b/i.test(text));

    if (triggersAsk) {
      // Query the builder client so HTTP simulator or mock emits real needs_input questions
      const client = createBuilderClient(get().builderMode, get().mockTransport);
      const controller = new AbortController();
      let receivedQuestions: string[] = [];
      let receivedMessage = 'Before drafting the specification, let me clarify a few operational details.';
      let unreachable = false;

      await client.send(
        { message: text, threadId: get().threadId },
        (ev) => {
          if (ev.type === 'thread') set({ threadId: ev.threadId });
          if (ev.type === 'frame') {
            set({ rawFrames: [...get().rawFrames, { ts: new Date().toISOString(), eventId: ev.eventId, raw: ev.raw }] });
          }
          if (ev.type === 'result' && ev.result.status === 'needs_input') {
            receivedQuestions = ev.result.questions;
            if (ev.result.message) receivedMessage = ev.result.message;
          }
          if (ev.type === 'error' && ev.code === 'SIMULATOR_UNREACHABLE') {
            unreachable = true;
          }
        },
        controller.signal
      );

      if (unreachable) {
        set({ simulatorUnreachable: true, bannerDismissed: false });
      }

      const cards = buildClarifyingCards(receivedQuestions, text);
      set({
        conversationBusy: false,
        clarifyingCards: cards,
        messages: [
          ...get().messages,
          { id: `a-${Date.now()}`, role: 'assistant', text: receivedMessage },
        ],
      });
      return;
    }

    // Specific prompt or follow-up: synthesize into live specification (never build straight from chat)
    const now = Date.now();
    const next = cloneSpec(get().spec);
    const touched: Record<string, number> = { ...get().touchedSections };
    let topicToOpen: string | null = get().activeChatTopic;
    let replyNote = '';

    if (isInitialTurn || !next.name) {
      const derivedName = deriveAgentName(text);
      next.name = derivedName;
      if (!get().slugManuallyEdited) next.slug = toKebabSlug(derivedName);
      next.description = text.slice(0, 180);
      next.intent.businessTask = text;
      if (!next.intent.audience) next.intent.audience = 'Internal backend service callers via HTTP /invoke';
      if (!next.intent.expectedOutputs) next.intent.expectedOutputs = 'Structured JSON response with citations';
      if (!next.intent.boundaries) next.intent.boundaries = 'Read-only operations unless explicitly approved.';
      if (!next.systemPrompt) {
        next.systemPrompt = `You are ${derivedName}, a headless enterprise AI agent service.\n\nHandle {{request_context}} according to your configured boundaries and emit structured JSON.`;
        next.promptVariables = syncVariables(next.systemPrompt, next.promptVariables);
      }
      touched.intent = now;
      touched.basics = now;
      touched.instructions = now;
      topicToOpen = null;
      replyNote =
        'I drafted your agent specification. Review the blueprint below, connect any suggested capabilities with one click, or ask to adjust any detail.';
    } else {
      const lower = text.toLowerCase();
      const portMatch = lower.match(/\bport\s*(?:to|=|:)?\s*(\d{2,5})\b/);

      if (portMatch) {
        const parsedPort = Number(portMatch[1]);
        if (parsedPort >= 1 && parsedPort <= 65535) {
          next.port = parsedPort;
          touched.profile = now;
          topicToOpen = 'model-runtime';
          replyNote = `Updated container listen port to ${parsedPort}. You can adjust runtime and container options in the Runtime card below.`;
        }
      } else if (lower.includes('workflow') || lower.includes('approval') || lower.includes('subagent') || lower.includes('budget')) {
        next.runtimeProfile = 'workflow';
        if (!next.workflow.objective) next.workflow.objective = next.intent.businessTask || text;
        if (lower.includes('approval')) {
          next.workflow.rules.push({
            id: `rule-${now}`,
            text: text.length > 20 ? text : 'Pause for human approval before executing external mutations.',
            isApprovalGate: true,
          });
        }
        touched.profile = now;
        touched.workflow = now;
        topicToOpen = 'workflow';
        replyNote = 'Switched to Agentic workflow and opened the Workflow controls below (contracts, approval gates, subagents, and budgets).';
      } else if (lower.includes('standard agent') || lower.includes('single loop')) {
        next.runtimeProfile = 'standard';
        touched.profile = now;
        topicToOpen = 'model-runtime';
        replyNote = 'Switched runtime profile to Standard agent.';
      } else if (lower.includes('fast')) {
        next.model = 'example-model-fast';
        touched.model = now;
        topicToOpen = 'model-runtime';
        replyNote = 'Switched model to example-model-fast. Model & runtime controls are open below.';
      } else if (lower.includes('model') || lower.includes('temperature') || lower.includes('token') || lower.includes('registry')) {
        touched.model = now;
        touched.profile = now;
        topicToOpen = 'model-runtime';
        replyNote = 'Opened the Model & Runtime card below so you can adjust model tuning, profile, registry, or port.';
      } else if (lower.includes('publish') || lower.includes('repo') || lower.includes('git')) {
        if (lower.includes('create')) {
          next.publication.mode = 'create_repo';
        } else if (lower.includes('disable')) {
          next.publication.mode = 'disabled';
        } else {
          next.publication.mode = 'existing_repo';
        }
        topicToOpen = 'publication';
        replyNote = 'Updated source publication preference and opened Source Publication controls below.';
      } else if (lower.includes('tool') || lower.includes('skill') || lower.includes('hub') || lower.includes('scope') || lower.includes('helper')) {
        touched.tools = now;
        touched.skills = now;
        topicToOpen = 'capabilities';
        replyNote = 'Opened Tools & Capabilities below. You can add suggested Component Hub items with one click or manage scopes and risk manually.';
      } else if (lower.includes('formal')) {
        next.systemPrompt = `${next.systemPrompt}\n\nTone constraint: Maintain strict formal enterprise language and concise schema-compliant JSON outputs.`.trim();
        touched.instructions = now;
        topicToOpen = 'instructions';
        replyNote = 'Applied a formal enterprise tone constraint to your Instructions.';
      } else if (lower.includes('intent') || lower.includes('audience') || lower.includes('boundary') || lower.includes('name') || lower.includes('slug')) {
        touched.intent = now;
        touched.basics = now;
        topicToOpen = 'intent-basics';
        replyNote = 'Opened the Intent & Identity card below so you can refine the task, audience, boundaries, or name.';
      } else {
        next.systemPrompt = `${next.systemPrompt}\n\nRefinement: ${text}`.trim();
        next.promptVariables = syncVariables(next.systemPrompt, next.promptVariables);
        touched.instructions = now;
        topicToOpen = 'instructions';
        replyNote = `Added that refinement to your Instructions.`;
      }
    }

    const suggestions = computeHubSuggestions(
      `${text} ${next.intent.businessTask} ${next.systemPrompt}`,
      collectSelectedHubIds(next)
    ).filter((s) => !get().dismissedIds.includes(s.item.id));

    set({
      spec: next,
      touchedSections: touched,
      suggestions,
      activeChatTopic: topicToOpen,
      conversationBusy: false,
      clarifyingCards: [],
      messages: [
        ...get().messages,
        {
          id: `a-${now}`,
          role: 'assistant',
          text: replyNote,
        },
      ],
    });
  },

  selectClarifyOption: (cardId, option) => {
    set({
      clarifyingCards: get().clarifyingCards.map((c) =>
        c.id === cardId ? { ...c, selectedOption: option, customText: '' } : c
      ),
    });
  },

  setClarifyCustomText: (cardId, customText) => {
    set({
      clarifyingCards: get().clarifyingCards.map((c) =>
        c.id === cardId ? { ...c, customText, selectedOption: '' } : c
      ),
    });
  },

  submitClarifyingAnswers: async (acceptSuggestionsOnly = false) => {
    const cards = get().clarifyingCards;
    if (cards.length === 0) return;

    const answers = cards.map((c) => {
      if (acceptSuggestionsOnly) {
        return c.selectedOption || c.options[0] || '';
      }
      return c.customText.trim() || c.selectedOption || c.options[0] || '';
    });

    const next = cloneSpec(get().spec);
    const firstUserMsg = get().messages.find((m) => m.role === 'user')?.text ?? '';
    const answerByField = new Map<ClarifyingCard['field'], string>();
    cards.forEach((c, idx) => {
      answerByField.set(c.field, answers[idx] ?? '');
    });

    const rawTaskAnswer = answerByField.get('task') ?? '';
    const cleanedTaskAnswer = rawTaskAnswer.startsWith('Use prompt goal:')
      ? firstUserMsg || rawTaskAnswer
      : rawTaskAnswer;

    next.intent.businessTask = cleanedTaskAnswer || firstUserMsg;
    next.intent.audience =
      answerByField.get('audience') || 'Internal platform service callers';
    next.intent.expectedOutputs =
      answerByField.get('outputs') || 'Structured JSON response';
    next.intent.boundaries =
      answerByField.get('boundaries') || 'Read-only unless explicitly approved';

    if (!next.name) {
      const nameSource = firstUserMsg.trim() || next.intent.businessTask;
      next.name = deriveAgentName(nameSource);
      if (!get().slugManuallyEdited) next.slug = toKebabSlug(next.name);
    }
    if (!next.description) {
      next.description = (firstUserMsg.trim() || next.intent.businessTask).slice(0, 180);
    }
    if (!next.systemPrompt) {
      next.systemPrompt = `You are ${next.name}, a headless Python AI agent service.\n\nPrimary objective: ${
        firstUserMsg.trim() || next.intent.businessTask
      }\nHandle {{caller_context}} requests and return structured outputs.`;
      next.promptVariables = syncVariables(next.systemPrompt, next.promptVariables);
    }

    const summary = answers.join(' | ');
    const suggestions = computeHubSuggestions(
      `${firstUserMsg} ${summary}`,
      collectSelectedHubIds(next)
    );

    const now = Date.now();
    set({
      spec: next,
      clarifyingCards: [],
      suggestions,
      touchedSections: { intent: now, basics: now, instructions: now },
      messages: [
        ...get().messages,
        { id: `u-${now}`, role: 'user', text: `Clarifications: ${summary}` },
        {
          id: `a-${now + 1}`,
          role: 'assistant',
          text: 'Specification updated from your answers. You can edit any field on the right, wire suggested Component Hub items, and continue to Review.',
        },
      ],
    });
  },

  addHubComponent: (item, pinnedVersion) => {
    const next = cloneSpec(get().spec);
    const now = Date.now();
    let touchedSection = 'tools';

    if (item.type === 'tool') {
      const tool: ToolSpec = {
        id: item.id,
        name: item.name,
        mcpServer: item.mcpServer ?? '',
        scopes: [...(item.scopes ?? [])],
        risk: item.risk ?? 'low',
        hubVersion: pinnedVersion,
        deprecated: item.status === 'deprecated',
      };
      next.tools = [...next.tools.filter((t) => t.id !== item.id), tool];
      touchedSection = 'tools';
    } else if (item.type === 'skill') {
      const skill: SkillSpec = {
        id: item.id,
        name: item.name,
        instructions: item.instructions ?? '',
        resources: [...(item.resources ?? [])],
        hubVersion: pinnedVersion,
        deprecated: item.status === 'deprecated',
      };
      next.skills = [...next.skills.filter((s) => s.id !== item.id), skill];
      touchedSection = 'skills';
    } else if (item.type === 'agent') {
      const agent: CollaboratorAgentSpec = {
        id: item.id,
        slug: item.slug ?? toKebabSlug(item.name),
        name: item.name,
        version: Number.parseInt(pinnedVersion.split('.')[0] ?? '1', 10) || 1,
        endpoint: item.endpoint ?? 'https://agents.platform.internal/v1/invoke',
        hubVersion: pinnedVersion,
        deprecated: item.status === 'deprecated',
      };
      next.collaboratorAgents = [
        ...next.collaboratorAgents.filter((a) => a.id !== item.id),
        agent,
      ];
      touchedSection = 'skills';
    } else if (item.type === 'prompt') {
      const prompt: PromptTemplateSpec = {
        id: item.id,
        name: item.name,
        content: item.promptContent ?? '',
        hubVersion: pinnedVersion,
        deprecated: item.status === 'deprecated',
      };
      next.prompts = [...next.prompts.filter((p) => p.id !== item.id), prompt];
      touchedSection = 'skills';
    }

    set({
      spec: next,
      wiredIds: Array.from(new Set([...get().wiredIds, item.id])),
      touchedSections: { ...get().touchedSections, [touchedSection]: now },
    });
  },

  dismissSuggestion: (itemId) => {
    set({
      dismissedIds: [...get().dismissedIds, itemId],
      suggestions: get().suggestions.filter((s) => s.item.id !== itemId),
    });
  },

  startBuild: async () => {
    if (activeAbortController) {
      activeAbortController.abort();
    }
    stopElapsedTimer();

    const controller = new AbortController();
    activeAbortController = controller;

    const specSnapshot = cloneSpec(get().spec);
    if (specSnapshot.publication.mode !== 'disabled') {
      specSnapshot.publication.status = 'pending';
    }

    const compiled = compileSpec(specSnapshot);
    const startTs = Date.now();

    set({
      view: 'build',
      spec: specSnapshot,
      lifecycle: 'building',
      buildState: 'streaming',
      currentStage: 'queued',
      completedStages: [],
      elapsedSeconds: 0,
      reconnecting: false,
      activeBuildId: null,
      lastEventId: null,
      buildResult: null,
      buildError: null,
      midBuildQuestions: [],
    });

    elapsedTimerHandle = setInterval(() => {
      set({ elapsedSeconds: Math.floor((Date.now() - startTs) / 1000) });
    }, 1000);

    const client = createBuilderClient(get().builderMode, get().mockTransport);

    const handleEvent = (ev: BuildEvent) => {
      if (ev.type === 'thread') {
        set({ threadId: ev.threadId });
        return;
      }
      if (ev.type === 'accepted') {
        set({ activeBuildId: ev.buildId });
        return;
      }
      if (ev.type === 'frame') {
        set({
          lastEventId: ev.eventId ?? get().lastEventId,
          rawFrames: [
            ...get().rawFrames,
            { ts: new Date().toISOString(), eventId: ev.eventId, raw: ev.raw },
          ],
        });
        return;
      }
      if (ev.type === 'stage') {
        const prev = get().currentStage;
        const completed =
          prev && prev !== ev.stage && !get().completedStages.includes(prev)
            ? [...get().completedStages, prev]
            : get().completedStages;
        set({
          currentStage: ev.stage,
          completedStages: completed,
          reconnecting: false,
        });
        return;
      }
      if (ev.type === 'heartbeat') {
        return;
      }
      if (ev.type === 'result') {
        stopElapsedTimer();
        const res = ev.result;
        if (res.status === 'ready') {
          const nextRev = get().revision + 1;
          const updatedSpec = cloneSpec(get().spec);
          if (updatedSpec.publication.mode !== 'disabled') {
            updatedSpec.publication.status = 'not_requested';
          }
          const finalImageUri =
            res.imageUri ??
            `${updatedSpec.targetRegistry}/${updatedSpec.slug}:rev-${nextRev}`;
          const finalDigest =
            res.digest ?? `sha256:${(updatedSpec.slug + nextRev).padEnd(16, '7').slice(0, 16)}a4c9f1`;

          set({
            spec: updatedSpec,
            lastBuiltSpec: cloneSpec(updatedSpec),
            revision: nextRev,
            lifecycle: 'built',
            buildState: 'ready',
            currentStage: 'done',
            completedStages: [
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
            ],
            buildResult: {
              ...res,
              imageUri: finalImageUri,
              digest: finalDigest,
            },
          });
        } else if (res.status === 'needs_input') {
          set({
            buildState: 'needs_input',
            midBuildQuestions: res.questions,
            buildResult: res,
          });
        } else {
          set({
            lifecycle: get().lastBuiltSpec ? 'built' : 'failed',
            buildState: 'failed',
            buildResult: res,
            buildError: { code: 'BUILD_FAILED', message: res.message, status: null },
          });
        }
        return;
      }

      if (ev.type === 'error') {
        if (ev.code === 'CONNECTION_DROPPED' && client.resume && get().activeBuildId) {
          set({ reconnecting: true });
          const buildId = get().activeBuildId!;
          const cursor = get().lastEventId;
          setTimeout(() => {
            if (!controller.signal.aborted && get().buildState === 'streaming') {
              void client.resume?.(buildId, cursor, handleEvent, controller.signal);
            }
          }, 900);
          return;
        }

        stopElapsedTimer();
        if (ev.code === 'CANCELLED') {
          set({
            buildState: 'cancelled',
            lifecycle: get().lastBuiltSpec ? 'built' : 'in_process',
            reconnecting: false,
          });
          return;
        }
        if (ev.code === 'TIMEOUT') {
          set({
            buildState: 'timeout',
            lifecycle: get().lastBuiltSpec ? 'built' : 'failed',
            buildError: { code: ev.code, message: ev.message, status: ev.status },
          });
          return;
        }
        if (ev.code === 'SIMULATOR_UNREACHABLE') {
          set({
            simulatorUnreachable: true,
            bannerDismissed: false,
          });
        }
        set({
          buildState: 'failed',
          lifecycle: get().lastBuiltSpec ? 'built' : 'failed',
          reconnecting: false,
          buildError: { code: ev.code, message: ev.message, status: ev.status },
        });
      }
    };

    await client.send(
      { message: compiled.message, threadId: get().threadId },
      handleEvent,
      controller.signal
    );
  },

  answerMidBuildQuestions: async (answersText) => {
    const clean = answersText.trim();
    if (!clean) return;
    const next = cloneSpec(get().spec);
    next.systemPrompt = `${next.systemPrompt}\n\nBuild clarifications: ${clean}`.trim();
    set({
      spec: next,
      midBuildQuestions: [],
    });
    await get().startBuild();
  },

  cancelBuild: async () => {
    const client = createBuilderClient(get().builderMode, get().mockTransport);
    const buildId = get().activeBuildId;

    if (client.cancel && buildId) {
      set({ buildState: 'cancelling' });
      await client.cancel(buildId);
      activeAbortController?.abort();
      stopElapsedTimer();
      set({
        buildState: 'cancelled',
        lifecycle: get().lastBuiltSpec ? 'built' : 'in_process',
        reconnecting: false,
      });
      return;
    }

    activeAbortController?.abort();
    stopElapsedTimer();
    set({
      buildState: 'cancelled',
      lifecycle: get().lastBuiltSpec ? 'built' : 'in_process',
      reconnecting: false,
    });
  },

  resetForAnotherChange: () => {
    set({
      view: 'authoring',
      buildState: 'empty',
      buildError: null,
    });
  },

  resetStudio: () => {
    activeAbortController?.abort();
    stopElapsedTimer();
    set({
      view: 'authoring',
      spec: createInitialSpec(),
      slugManuallyEdited: false,
      lastBuiltSpec: null,
      revision: 0,
      lifecycle: 'in_process',
      threadId: null,
      messages: [],
      clarifyingCards: [],
      suggestions: [],
      wiredIds: [],
      dismissedIds: [],
      buildState: 'empty',
      currentStage: null,
      completedStages: [],
      elapsedSeconds: 0,
      reconnecting: false,
      activeBuildId: null,
      lastEventId: null,
      buildResult: null,
      buildError: null,
      midBuildQuestions: [],
      rawFrames: [],
    });
  },

  goBack: async () => {
    const state = get();
    if (state.view === 'build') {
      if (state.buildState === 'streaming' || state.buildState === 'cancelling') {
        await state.cancelBuild();
      }
      set({ view: 'review' });
      return;
    }
    if (state.view === 'review') {
      set({ view: 'authoring' });
      return;
    }
    if (state.view === 'authoring' && state.messages.length > 0) {
      state.resetStudio();
    }
  },
}));
