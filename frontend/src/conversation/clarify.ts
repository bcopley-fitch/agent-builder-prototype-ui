import { HUB_CATALOG } from '../hub/catalog';
import { detectDomain, type DomainProfile } from './domain';

export type ClarifyField = 'task' | 'audience' | 'outputs' | 'boundaries' | 'tools';

export interface ClarifyOption {
  /** What is shown and stored as the answer. */
  label: string;
  /** Optional one-line explanation under the label. */
  detail?: string;
  /** Hub component this option wires up when chosen (tools question only). */
  hubId?: string;
}

export interface ClarifyingCard {
  id: string;
  field: ClarifyField;
  question: string;
  /** Why the studio is asking: shown under the question. */
  hint: string;
  options: ClarifyOption[];
  /** Index into options of the studio's recommended answer. */
  recommendedIndex: number;
  multiSelect: boolean;
  selected: string[];
  customText: string;
}

const FIELD_ORDER: ClarifyField[] = ['task', 'audience', 'outputs', 'boundaries', 'tools'];

/** Detect which parts of the brief are already answered so the studio never re-asks them. */
export function detectCoveredFields(brief: string): Set<ClarifyField> {
  const lower = brief.toLowerCase();
  const covered = new Set<ClarifyField>();
  const words = lower.split(/\s+/).filter(Boolean).length;

  if (words >= 6 && /\b(summari[sz]e|review|check|analy[sz]e|triage|reconcile|monitor|extract|classif|answer|draft|compare|search|generate|validate|route|detect|track|score)\w*/.test(lower)) {
    covered.add('task');
  }
  if (/\b(for (?:our |the )?\w+ (?:team|analysts?|engineers?|users?|agents?|ops)|used by|called by|consumed by|on-call|analysts?|webhook|pipeline|batch job|scheduler|reviewers?)\b/.test(lower)) {
    covered.add('audience');
  }
  // "report" alone is usually the input ("credit reports"), so it does not count here.
  if (/\b(json|markdown|schema|csv|table|payload|summary with|returns?|outputs?|emits?|respond(?:s)? with)\b/.test(lower)) {
    covered.add('outputs');
  }
  if (/\b(never|must not|mustn't|do not|don't|read-only|read only|approval|approve|escalat|without changing|only cite)\b/.test(lower)) {
    covered.add('boundaries');
  }
  if (/\b(search(?:es)? the web|web search|database|lookup|look up|pdfs?|telemetry|crm|tools?|data sources?)\b/.test(lower)) {
    covered.add('tools');
  }
  return covered;
}

/** Map a free-text builder question onto the spec field it is about. */
export function classifyQuestionField(question: string): ClarifyField | null {
  const lower = question.toLowerCase();
  if (/\b(consumer|audience|who|downstream|caller|calls?)\b/.test(lower)) return 'audience';
  if (/\b(output|format|json|schema|latency|emit|return)\b/.test(lower)) return 'outputs';
  if (/\b(boundar|prohibit|refuse|escalat|off-limits|strict|approval|never)\b/.test(lower)) return 'boundaries';
  if (/\b(tool|data source|connector|web search|file reader|lookup|records)\b/.test(lower)) return 'tools';
  if (/\b(task|objective|goal|perform|purpose)\b/.test(lower)) return 'task';
  return null;
}

function subjectFor(agentName: string): string {
  const clean = agentName.trim();
  return clean && clean !== 'Custom Agent' ? clean : 'this agent';
}

function toolOptions(profile: DomainProfile): ClarifyOption[] {
  const options: ClarifyOption[] = [];
  for (const id of profile.hubIds) {
    const item = HUB_CATALOG.find((c) => c.id === id && c.type === 'tool' && c.status === 'published');
    if (!item) continue;
    options.push({ label: item.name, detail: item.reasonHint, hubId: item.id });
    if (options.length >= 3) break;
  }
  options.push({ label: 'No external tools for now', detail: 'Works only with what callers send it' });
  return options;
}

function taskOptions(brief: string, profile: DomainProfile): ClarifyOption[] {
  const short = brief.trim().replace(/\s+/g, ' ');
  const label = profile.key === 'general' ? 'requests' : `${profile.label} requests`;
  return [
    { label: short.length > 0 ? short : `Answer ${label}`, detail: 'Keep the task exactly as you described it' },
    { label: `Answer one ${profile.key === 'general' ? 'request' : profile.label + ' request'} per call and return the result`, detail: 'Simple request / response' },
    { label: 'Run a multi-step process: gather inputs, analyse, then report', detail: 'May use several tools per request' },
  ];
}

function buildCard(
  field: ClarifyField,
  brief: string,
  agentName: string,
  profile: DomainProfile,
  idx: number,
  serverQuestion?: string
): ClarifyingCard {
  const subject = subjectFor(agentName);
  const domainNote = profile.key === 'general' ? '' : ` for ${profile.label}`;

  const presets: Record<ClarifyField, { question: string; hint: string; options: ClarifyOption[]; multi: boolean }> = {
    task: {
      question: `What should ${subject} do on each request?`,
      hint: 'A clear task is what the builder turns into the agent’s instructions.',
      options: taskOptions(brief, profile),
      multi: false,
    },
    audience: {
      question: `Who or what will call ${subject}?`,
      hint: 'This sets the tone and how strict the response format needs to be.',
      options: profile.audiences.map((label) => ({ label })),
      multi: false,
    },
    outputs: {
      question: `What should ${subject} return?`,
      hint: `Callers depend on a predictable shape${domainNote}. You can refine the schema later.`,
      options: profile.outputs.map((label) => ({ label })),
      multi: false,
    },
    boundaries: {
      question: `What must ${subject} never do?`,
      hint: 'Boundaries go into the instructions. Protected actions are also enforced by the platform.',
      options: profile.boundaries.map((label) => ({ label })),
      multi: true,
    },
    tools: {
      question: `Which data sources should ${subject} request access to?`,
      hint: 'Pick any. Requesting a tool does not grant access; it is reviewed before use.',
      options: toolOptions(profile),
      multi: true,
    },
  };

  const preset = presets[field];
  const recommended = preset.options[0]?.label ?? '';
  return {
    id: `clarify-${field}-${idx}-${Date.now()}`,
    field,
    // Prefer the builder's own wording when it asked something we could not classify.
    question: serverQuestion ?? preset.question,
    hint: preset.hint,
    options: preset.options,
    recommendedIndex: 0,
    multiSelect: preset.multi,
    selected: preset.multi ? [] : [recommended],
    customText: '',
  };
}

/**
 * Turn the builder's needs_input questions plus the brief into 2-4 tailored
 * question cards. Fields the brief already answers are skipped, recognised
 * questions get domain-specific answers, and unrecognised ones are kept
 * verbatim with free text.
 */
export function planClarifyingQuestions(
  brief: string,
  agentName: string,
  serverQuestions: string[] = []
): ClarifyingCard[] {
  const profile = detectDomain(brief);
  const covered = detectCoveredFields(brief);
  const wanted = new Set<ClarifyField>();
  const verbatim: string[] = [];

  for (const q of serverQuestions) {
    const field = classifyQuestionField(q);
    if (field) wanted.add(field);
    else if (q.trim()) verbatim.push(q.trim());
  }
  if (wanted.size === 0 && verbatim.length === 0) {
    FIELD_ORDER.forEach((f) => wanted.add(f));
  }

  let fields = FIELD_ORDER.filter((f) => wanted.has(f) && !covered.has(f));
  // A very short brief always needs the task pinned down first.
  if (!covered.has('task') && !fields.includes('task') && brief.split(/\s+/).filter(Boolean).length < 5) {
    fields = ['task', ...fields];
  }
  // Ask at least two questions when there are still gaps, but never re-ask what
  // the brief answered. An empty result means the studio can draft straight away.
  for (const f of ['audience', 'outputs', 'boundaries', 'tools'] as ClarifyField[]) {
    if (fields.length >= 2) break;
    if (!fields.includes(f) && !covered.has(f)) fields.push(f);
  }

  const cards = fields.slice(0, 4).map((f, i) => buildCard(f, brief, agentName, profile, i));
  for (const q of verbatim) {
    if (cards.length >= 4) break;
    cards.push({
      id: `clarify-open-${cards.length}-${Date.now()}`,
      field: 'task',
      question: q,
      hint: 'The builder asked this directly. Answer in your own words.',
      options: [],
      recommendedIndex: -1,
      multiSelect: false,
      selected: [],
      customText: '',
    });
  }
  return cards;
}

/**
 * Pull intent the user already stated in a detailed brief, so drafting from it
 * does not leave those fields blank or fill them with generic defaults.
 */
export function extractIntentFromBrief(brief: string): {
  audience?: string;
  expectedOutputs?: string;
  boundaries?: string;
} {
  const text = brief.replace(/\s+/g, ' ').trim();
  const out: { audience?: string; expectedOutputs?: string; boundaries?: string } = {};
  const output = text.match(/\b(?:outputs?|returns?|emits?|produces?|generates?|prepares?)\s+(?:an?\s+|the\s+)?(.+?)(?:\s+for\s+([^.,;]+))?(?:[.;]|,\s+(?:and|then)\b|$)/i);
  if (output) {
    out.expectedOutputs = capitalise(output[1]);
    if (output[2]) out.audience = capitalise(output[2]);
  }
  const boundary = text.match(/\b(never|must not|without|do not|don't)\s+([^.;]+)/i);
  if (boundary) out.boundaries = capitalise(`${boundary[1]} ${boundary[2]}`);
  if (!out.audience) {
    const who = text.match(/\bfor (?:our |the )?([\w-]+ (?:team|analysts?|engineers?|ops|operations|reviewers?))\b/i);
    if (who) out.audience = capitalise(who[1]);
  }
  return out;
}

function capitalise(s: string): string {
  const t = s.trim().replace(/[.,;\s]+$/, '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/** The final answer text for a card (custom text wins over picked options). */
export function answerFor(card: ClarifyingCard, useRecommended = false): string {
  if (card.customText.trim()) return card.customText.trim();
  if (card.selected.length > 0) return card.selected.join('; ');
  if (useRecommended && card.recommendedIndex >= 0) {
    return card.options[card.recommendedIndex]?.label ?? '';
  }
  return '';
}

/** Hub ids picked on a tools card. */
export function selectedHubIds(card: ClarifyingCard): string[] {
  return card.options.filter((o) => o.hubId && card.selected.includes(o.label)).map((o) => o.hubId!);
}

export const FIELD_LABELS: Record<ClarifyField, string> = {
  task: 'Task',
  audience: 'Callers',
  outputs: 'Output',
  boundaries: 'Boundaries',
  tools: 'Data sources',
};
