import { create } from 'zustand';
import {
  createBuilderClient,
  type AgentSpec,
  type BuildEvent,
  type BuildResult,
  type BuildStage,
} from '../builder/client';
import { compileSpec, deriveAgentName, extractPromptVariables, toKebabSlug } from '../builder/compileSpec';
import { BUILDER_MODE, MOCK_TRANSPORT, type BuilderMode, type MockTransport } from '../builder/config';
import { createInitialSpec, type StarterExample } from '../builder/fixtures';
import {
  answerFor,
  extractIntentFromBrief,
  FIELD_LABELS,
  planClarifyingQuestions,
  selectedHubIds,
  type ClarifyingCard,
} from '../conversation/clarify';
import { detectDomain } from '../conversation/domain';
import { interpretFollowUp, missingItems, type ChangeNote } from '../conversation/followUp';
import { applyHubItem, selectedComponentIds, type SpecSection } from '../conversation/hub';
import { appendClause, draftInstructions, sentenceCase } from '../conversation/instructions';
import { HUB_CATALOG, type HubCatalogItem } from '../hub/catalog';
import { computeHubSuggestions, type HubSuggestion } from '../hub/suggestions';

export type { ClarifyingCard } from '../conversation/clarify';
export type { SpecSection } from '../conversation/hub';

export type ThemeMode = 'dark' | 'light';
export type StudioView = 'authoring' | 'review' | 'build';
export type WorkspaceTab = 'spec' | 'code';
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
  /** Question/answer pairs, shown instead of a run-on sentence. */
  recap?: Array<{ label: string; value: string }>;
  /** What this turn changed in the spec (clickable chips). */
  changes?: ChangeNote[];
  /** Spec before this turn, so the change can be undone. */
  undoSpec?: AgentSpec;
  undone?: boolean;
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

function syncVariables(promptText: string, existing: Record<string, string>): Record<string, string> {
  const keys = extractPromptVariables(promptText);
  const next: Record<string, string> = {};
  for (const key of keys) {
    next[key] = existing[key] ?? '';
  }
  return next;
}

/** Hub suggestions, ranked so the components that fit the agent's domain come first. */
function rankedSuggestions(
  context: string,
  spec: AgentSpec,
  dismissed: string[],
  opts: { skipTools?: boolean } = {}
): HubSuggestion[] {
  const domain = detectDomain(`${context} ${spec.intent.businessTask}`);
  const rank = (id: string) => {
    const i = domain.hubIds.indexOf(id);
    return i === -1 ? 99 : i;
  };
  return computeHubSuggestions(`${context} ${spec.intent.businessTask}`, selectedComponentIds(spec))
    .filter((s) => !dismissed.includes(s.item.id))
    .filter((s) => !(opts.skipTools && s.item.type === 'tool'))
    .sort((a, b) => rank(a.item.id) - rank(b.item.id));
}

let msgCounter = 0;
function msgId(prefix: 'u' | 'a'): string {
  msgCounter += 1;
  return `${prefix}-${Date.now()}-${msgCounter}`;
}

/** Fill the parts of a spec a brief can tell us, without generic filler. */
function draftFromBrief(base: AgentSpec, brief: string, slugLocked: boolean): AgentSpec {
  const next = cloneSpec(base);
  const profile = detectDomain(brief);
  const extracted = extractIntentFromBrief(brief);
  if (!next.name) {
    next.name = deriveAgentName(brief);
    if (!slugLocked) next.slug = toKebabSlug(next.name);
  }
  if (!next.description) next.description = sentenceCase(brief).slice(0, 180);
  if (!next.intent.businessTask) next.intent.businessTask = sentenceCase(brief);
  if (!next.intent.audience && extracted.audience) next.intent.audience = extracted.audience;
  if (!next.intent.expectedOutputs && extracted.expectedOutputs) next.intent.expectedOutputs = extracted.expectedOutputs;
  if (!next.intent.boundaries && extracted.boundaries) next.intent.boundaries = extracted.boundaries;
  if (!next.systemPrompt) {
    next.systemPrompt = draftInstructions(next, profile);
    next.promptVariables = syncVariables(next.systemPrompt, next.promptVariables);
  }
  return next;
}

function draftReply(spec: AgentSpec, wired: string[]): string {
  const open = missingItems(spec).filter((m) => !m.includes('optional'));
  const wiredNote = wired.length > 0 ? ` and requested ${wired.join(', ')}` : '';
  const openNote =
    open.length > 0
      ? ` Still open: ${open.join(', ')}. Pick a suggestion below or just tell me.`
      : ' Everything required is in place: refine anything you like, then Review and build.';
  return `Here is a first draft of ${spec.name}. I filled in the task and instructions${wiredNote}.${openNote}`;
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
  /** The author already chose data sources, so tool suggestions stop. */
  toolsDecided: boolean;
  touchedSections: Record<string, number>;
  /** Latest section the conversation pointed at; the workspace scrolls to it. */
  focusRequest: { section: SpecSection; ts: number } | null;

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
  runSettingsOpen: boolean;
  workspaceTab: WorkspaceTab;

  toggleTheme: () => void;
  setBuilderMode: (mode: BuilderMode) => void;
  setMockTransport: (transport: MockTransport) => void;
  switchToMockFromBanner: () => void;
  dismissBanner: () => void;
  setView: (view: StudioView) => void;
  setHubDrawerOpen: (open: boolean) => void;
  setDeveloperOpen: (open: boolean) => void;
  setRunSettingsOpen: (open: boolean) => void;
  setWorkspaceTab: (tab: WorkspaceTab) => void;
  focusSection: (section: SpecSection) => void;

  updateSpec: (updater: (draft: AgentSpec) => AgentSpec, touchedSection?: string) => void;
  updateName: (name: string) => void;
  updateSlug: (slug: string) => void;
  updateInstructions: (systemPrompt: string) => void;
  discardDraftChanges: () => void;

  applyStarter: (starter: StarterExample) => void;
  submitConversationPrompt: (text: string) => Promise<void>;
  selectClarifyOption: (cardId: string, option: string) => void;
  setClarifyCustomText: (cardId: string, text: string) => void;
  submitClarifyingAnswers: (useRecommended?: boolean) => Promise<void>;
  undoMessage: (messageId: string) => void;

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
  toolsDecided: false,
  touchedSections: {},
  focusRequest: null,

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
  // On narrow screens the panel overlays the spec, so it starts closed there.
  runSettingsOpen: typeof window === 'undefined' ? true : window.innerWidth >= 1200,
  workspaceTab: 'spec',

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

  setRunSettingsOpen: (open) => set({ runSettingsOpen: open }),

  setWorkspaceTab: (tab) => set({ workspaceTab: tab }),

  focusSection: (section) => {
    const now = Date.now();
    set({
      workspaceTab: 'spec',
      runSettingsOpen: section === 'model' || section === 'runtime' ? true : get().runSettingsOpen,
      focusRequest: { section, ts: now },
      touchedSections: { ...get().touchedSections, [section]: now },
    });
  },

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
    const suggestions = rankedSuggestions(starter.prompt, merged, []);
    const now = Date.now();

    set({
      spec: merged,
      slugManuallyEdited: false,
      messages: [
        { id: msgId('u'), role: 'user', text: starter.prompt },
        {
          id: msgId('a'),
          role: 'assistant',
          text: `Here is a first draft of ${merged.name}. Task, callers, output and boundaries are filled in from the example. Connect the suggested components below, or tell me what to change.`,
          changes: [
            { section: 'intent', label: 'Intent drafted' },
            { section: 'instructions', label: 'Instructions drafted' },
          ],
        },
      ],
      clarifyingCards: [],
      suggestions,
      wiredIds: [],
      dismissedIds: [],
      focusRequest: { section: 'intent', ts: now },
      touchedSections: { intent: now, basics: now, instructions: now },
    });
  },

  submitConversationPrompt: async (rawText) => {
    const text = rawText.trim();
    if (!text || get().conversationBusy) return;

    // Typing while questions are open: keep the answers picked so far, then apply the message.
    if (get().clarifyingCards.length > 0) {
      await get().submitClarifyingAnswers(false);
    }

    const existingMessages = get().messages;
    const isInitialTurn = existingMessages.length === 0;
    set({
      messages: [...existingMessages, { id: msgId('u'), role: 'user', text }],
      conversationBusy: true,
      clarifyingCards: [],
    });

    if (isInitialTurn) {
      const words = text.split(/\s+/).filter(Boolean).length;
      const vague = words < 12 || /\bask\b/i.test(text);
      let serverQuestions: string[] = [];
      let serverMessage = '';

      if (vague) {
        // Ask the builder (simulator or real service) what it still needs.
        const client = createBuilderClient(get().builderMode, get().mockTransport);
        const controller = new AbortController();
        let unreachable = false;
        await client.send(
          { message: text, threadId: get().threadId },
          (ev) => {
            if (ev.type === 'thread') set({ threadId: ev.threadId });
            if (ev.type === 'frame') {
              set({ rawFrames: [...get().rawFrames, { ts: new Date().toISOString(), eventId: ev.eventId, raw: ev.raw }] });
            }
            if (ev.type === 'result' && ev.result.status === 'needs_input') {
              serverQuestions = ev.result.questions;
              serverMessage = ev.result.message;
            }
            if (ev.type === 'error' && ev.code === 'SIMULATOR_UNREACHABLE') unreachable = true;
          },
          controller.signal
        );
        if (unreachable) set({ simulatorUnreachable: true, bannerDismissed: false });
      }

      const name = deriveAgentName(text);
      const cards = vague ? planClarifyingQuestions(text, name, serverQuestions) : [];
      if (cards.length > 0) {
        const lead =
          cards.length === 1
            ? 'One quick question before I draft the specification.'
            : `${cards.length} quick questions before I draft the specification. Each has a recommended answer, so you can also accept them all at once.`;
        set({
          conversationBusy: false,
          clarifyingCards: cards,
          messages: [
            ...get().messages,
            { id: msgId('a'), role: 'assistant', text: serverMessage && !/clarify|operational/i.test(serverMessage) ? `${serverMessage} ${lead}` : lead },
          ],
        });
        return;
      }

      // Detailed brief: draft straight away (never build straight from chat).
      const before = cloneSpec(get().spec);
      const next = draftFromBrief(before, text, get().slugManuallyEdited);
      const now = Date.now();
      set({
        spec: next,
        conversationBusy: false,
        suggestions: rankedSuggestions(text, next, get().dismissedIds),
        touchedSections: { ...get().touchedSections, intent: now, basics: now, instructions: now },
        focusRequest: { section: 'intent', ts: now },
        messages: [
          ...get().messages,
          {
            id: msgId('a'),
            role: 'assistant',
            text: draftReply(next, []),
            changes: [
              { section: 'basics', label: `Named ${next.name}` },
              { section: 'intent', label: 'Intent drafted' },
              { section: 'instructions', label: 'Instructions drafted' },
            ],
            undoSpec: before,
          },
        ],
      });
      return;
    }

    // Follow-up: interpret every request in the message and say exactly what changed.
    const before = cloneSpec(get().spec);
    const result = interpretFollowUp(text, before, { slugLocked: get().slugManuallyEdited });
    const now = Date.now();
    const touched = { ...get().touchedSections };
    for (const c of result.changes) touched[c.section] = now;
    if (result.changed) {
      result.spec.promptVariables = syncVariables(result.spec.systemPrompt, result.spec.promptVariables);
    }
    const newlyWired = result.spec.tools
      .concat()
      .map((t) => t.id)
      .filter((id) => !before.tools.some((t) => t.id === id));

    set({
      spec: result.spec,
      conversationBusy: false,
      touchedSections: touched,
      wiredIds: Array.from(new Set([...get().wiredIds, ...newlyWired])),
      focusRequest: result.focus ? { section: result.focus, ts: now } : get().focusRequest,
      suggestions: rankedSuggestions(text, result.spec, get().dismissedIds, { skipTools: get().toolsDecided }),
      messages: [
        ...get().messages,
        {
          id: msgId('a'),
          role: 'assistant',
          text: result.reply,
          changes: result.changes,
          undoSpec: result.changed ? before : undefined,
        },
      ],
    });
  },

  selectClarifyOption: (cardId, option) => {
    set({
      clarifyingCards: get().clarifyingCards.map((c) => {
        if (c.id !== cardId) return c;
        if (!c.multiSelect) return { ...c, selected: [option], customText: '' };
        // "No external tools" is exclusive with real tools.
        const exclusive = /^no /i.test(option);
        const has = c.selected.includes(option);
        let selected = has ? c.selected.filter((s) => s !== option) : [...c.selected, option];
        if (!has && exclusive) selected = [option];
        if (!has && !exclusive) selected = selected.filter((s) => !/^no /i.test(s));
        return { ...c, selected };
      }),
    });
  },

  setClarifyCustomText: (cardId, customText) => {
    set({
      clarifyingCards: get().clarifyingCards.map((c) =>
        c.id === cardId ? { ...c, customText, selected: c.multiSelect ? c.selected : [] } : c
      ),
    });
  },

  submitClarifyingAnswers: async (useRecommended = false) => {
    const cards = get().clarifyingCards;
    if (cards.length === 0) return;

    const firstUserMsg = get().messages.find((m) => m.role === 'user')?.text ?? '';
    const before = cloneSpec(get().spec);
    let next = draftFromBrief(before, firstUserMsg, get().slugManuallyEdited);
    const recap: Array<{ label: string; value: string }> = [];
    const wired: string[] = [];
    const changes: ChangeNote[] = [
      { section: 'basics', label: `Named ${next.name}` },
      { section: 'instructions', label: 'Instructions drafted' },
    ];
    let noTools = false;

    for (const card of cards) {
      const answer = answerFor(card, useRecommended);
      if (!answer) continue;
      recap.push({ label: card.field === 'task' && card.options.length === 0 ? card.question : FIELD_LABELS[card.field], value: answer });
      switch (card.field) {
        case 'task':
          if (card.options.length === 0) {
            // Free-form builder question: keep the answer with the task.
            next.intent.businessTask = `${next.intent.businessTask.replace(/[.\s]+$/, '')}. ${sentenceCase(card.question)} ${answer}.`;
          } else {
            const base = sentenceCase(firstUserMsg).replace(/[.\s]+$/, '');
            if (card.customText.trim()) next.intent.businessTask = answer;
            else if (answer === card.options[0]?.label) next.intent.businessTask = base;
            else next.intent.businessTask = `${base}. ${answer}.`;
          }
          break;
        case 'audience':
          next.intent.audience = answer;
          break;
        case 'outputs':
          next.intent.expectedOutputs = answer;
          break;
        case 'boundaries':
          for (const part of answer.split(/;\s*/)) {
            next.intent.boundaries = appendClause(next.intent.boundaries, part);
          }
          break;
        case 'tools': {
          const picked = card.customText.trim() ? [] : useRecommended && card.selected.length === 0 ? [card.options[0]?.hubId].filter(Boolean) as string[] : selectedHubIds(card);
          noTools = card.selected.some((s) => /^no /i.test(s));
          for (const id of picked) {
            const item = HUB_CATALOG.find((c) => c.id === id);
            if (!item) continue;
            next = applyHubItem(next, item, item.defaultVersion).spec;
            wired.push(item.name);
          }
          if (card.customText.trim()) {
            next.systemPrompt = `${next.systemPrompt}\n\nData sources requested by the author: ${card.customText.trim()}`;
          }
          break;
        }
      }
    }
    changes.push({ section: 'intent', label: 'Intent from your answers' });
    if (wired.length > 0) changes.push({ section: 'tools', label: `Requested ${wired.join(', ')}` });

    const now = Date.now();
    // Once the tools question is answered, stop proposing other tools; skills and helpers still fit.
    const toolsDecided = cards.some((c) => c.field === 'tools' && (c.selected.length > 0 || c.customText.trim()));
    const suggestions = rankedSuggestions(
      `${firstUserMsg} ${recap.map((r) => r.value).join(' ')}`,
      next,
      get().dismissedIds,
      { skipTools: toolsDecided || noTools }
    );

    set({
      spec: next,
      clarifyingCards: [],
      toolsDecided: toolsDecided || noTools,
      suggestions,
      wiredIds: Array.from(new Set([...get().wiredIds, ...next.tools.map((t) => t.id)])),
      touchedSections: { intent: now, basics: now, instructions: now, tools: now },
      focusRequest: { section: 'intent', ts: now },
      messages: [
        ...get().messages,
        { id: msgId('u'), role: 'user', text: useRecommended ? 'Use the recommended answers.' : 'Here are my answers.', recap },
        { id: msgId('a'), role: 'assistant', text: draftReply(next, wired), changes, undoSpec: before },
      ],
    });
  },

  undoMessage: (messageId) => {
    const msg = get().messages.find((m) => m.id === messageId);
    if (!msg?.undoSpec || msg.undone) return;
    const now = Date.now();
    set({
      spec: cloneSpec(msg.undoSpec),
      touchedSections: Object.fromEntries((msg.changes ?? []).map((c) => [c.section, now])),
      messages: get().messages.map((m) => (m.id === messageId ? { ...m, undone: true } : m)),
    });
  },

  addHubComponent: (item, pinnedVersion) => {
    const { spec: next, section } = applyHubItem(cloneSpec(get().spec), item, pinnedVersion);
    set({
      spec: next,
      wiredIds: Array.from(new Set([...get().wiredIds, item.id])),
      touchedSections: { ...get().touchedSections, [section]: Date.now() },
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
      focusRequest: null,
      toolsDecided: false,
      workspaceTab: 'spec',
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
