import { toKebabSlug } from '../builder/compileSpec';
import type { AgentSpec } from '../builder/types';
import { HUB_CATALOG, type HubCatalogItem } from '../hub/catalog';
import { applyHubItem, removeHubItem, type SpecSection } from './hub';
import { addRule, appendClause, sentenceCase, setStyleLine } from './instructions';

export interface ChangeNote {
  section: SpecSection;
  label: string;
}

export interface FollowUpResult {
  spec: AgentSpec;
  changes: ChangeNote[];
  reply: string;
  /** Section the UI should bring into view. */
  focus: SpecSection | null;
  /** False when nothing was changed (a question, or nothing recognised). */
  changed: boolean;
}

/** Words people use for each Hub component, beyond its catalog name. */
const HUB_SYNONYMS: Record<string, RegExp> = {
  'tool-web-search': /\b(web search|search the web|internet|online search|search tool)\b/,
  'tool-file-reader': /\b(file reader|document reader|reads? (?:the )?(?:files?|pdfs?|documents?)|pdf reader|parse (?:the )?(?:files?|pdfs?|documents?))\b/,
  'tool-data-lookup': /\b(data lookup|database|db|records lookup|internal records|sql|query (?:the )?data)\b/,
  'tool-legacy-webhook': /\b(webhook|notifier|notify)\b/,
  'skill-summarising': /\b(summari[sz](?:ing|ation|e)? skill|summari[sz]ing|summary skill)\b/,
  'skill-anomaly-check': /\b(anomaly|policy check|validation skill)\b/,
  'prompt-report-template': /\b(report template|json template|template prompt)\b/,
  'agent-citation-verifier': /\b(fact[- ]?check\w*|citation verifier|verifier agent|verify citations)\b/,
};

const ADD_VERB = /\b(add|connect|use|include|wire|attach|enable|give it|needs?|want|hook up|plug in)\b/;
const REMOVE_VERB = /\b(remove|drop|delete|disable|disconnect|without|no longer|get rid of|don'?t need|do not need|don'?t use|do not use|never use|stop using)\b/;

function matchHubItems(lower: string): HubCatalogItem[] {
  return HUB_CATALOG.filter((item) => {
    if (lower.includes(item.name.toLowerCase())) return true;
    const syn = HUB_SYNONYMS[item.id];
    return syn ? syn.test(lower) : false;
  });
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+|;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isQuestion(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return (
    lower.endsWith('?') &&
    /^(what|which|how|why|does|do|is|are|can|could|should|who|where|when)\b/.test(lower)
  );
}

function describeSpec(spec: AgentSpec): string {
  const tools = spec.tools.map((t) => t.name).join(', ') || 'none yet';
  const parts = [
    `${spec.name || 'This agent'}: ${spec.intent.businessTask || spec.description || 'no task set yet'}.`,
    `Callers: ${spec.intent.audience || 'not set'}.`,
    `Output: ${spec.intent.expectedOutputs || 'not set'}.`,
    `Tools: ${tools}.`,
  ];
  return parts.join(' ');
}

export function missingItems(spec: AgentSpec): string[] {
  const missing: string[] = [];
  if (!spec.name.trim()) missing.push('a name');
  if (!spec.systemPrompt.trim()) missing.push('instructions');
  if (!spec.intent.audience.trim()) missing.push('who calls it');
  if (!spec.intent.expectedOutputs.trim()) missing.push('an output format');
  if (!spec.intent.boundaries.trim()) missing.push('boundaries');
  if (spec.tools.length === 0) missing.push('a data source (optional)');
  return missing;
}

function answerQuestion(text: string, spec: AgentSpec): string {
  const lower = text.toLowerCase();
  if (/\b(tools?|data sources?|capabilit)/.test(lower)) {
    if (spec.tools.length === 0) {
      return 'No tools are requested yet. Say "add web search" (or file reader, data lookup), or browse the Component Hub.';
    }
    return `Requested tools: ${spec.tools
      .map((t) => `${t.name}${t.hubVersion ? ` @${t.hubVersion}` : ''} (${t.risk} risk)`)
      .join(', ')}. None of these are granted until review.`;
  }
  if (/\b(missing|left|ready|need to|before (?:i|we) build)\b/.test(lower)) {
    const missing = missingItems(spec);
    return missing.length === 0
      ? 'Everything required is in place. Open Review and build when you are ready.'
      : `Still open: ${missing.join(', ')}. Only the name and instructions are required to build.`;
  }
  if (/\b(model|temperature)\b/.test(lower)) {
    return `Using ${spec.model} at temperature ${spec.temperature} with up to ${spec.maxTokens} output tokens. Change these in Run settings or ask, e.g. "use the fast model".`;
  }
  if (/\b(workflow|profile|runtime)\b/.test(lower)) {
    return spec.runtimeProfile === 'workflow'
      ? 'This is an Agentic workflow: a supervisor that follows ordered steps and can delegate to subagents, with approvals enforced by the platform.'
      : 'This is a Standard agent: one agent loop with tools and bounded execution. Ask for approval steps or subagents to switch to an Agentic workflow.';
  }
  return describeSpec(spec);
}

/**
 * Interpret a follow-up message against the current spec. Every recognised
 * request in the message is applied, so "use the fast model and add web
 * search" makes two changes. Unrecognised instructions become an explicit
 * rule (never a raw "Refinement:" blob), and questions are answered without
 * touching the spec.
 */
export function interpretFollowUp(
  rawText: string,
  current: AgentSpec,
  opts: { slugLocked?: boolean } = {}
): FollowUpResult {
  const text = rawText.trim();
  const spec: AgentSpec = JSON.parse(JSON.stringify(current));
  const changes: ChangeNote[] = [];
  const note = (section: SpecSection, label: string) => changes.push({ section, label });

  if (isQuestion(text)) {
    return { spec, changes, reply: answerQuestion(text, spec), focus: null, changed: false };
  }

  const consumed = new Set<string>();

  for (const sentence of splitSentences(text)) {
    const lower = sentence.toLowerCase();

    // Rename
    const rename = sentence.match(/\b(?:call it|name it|rename(?: it)?(?: to)?|(?:its|the) name (?:is|should be))\s+["“']?([^"”'.,;]+)["”']?/i);
    if (rename) {
      const name = sentenceCase(rename[1]).replace(/\b\w/g, (c) => c.toUpperCase());
      spec.name = name;
      if (!opts.slugLocked) spec.slug = toKebabSlug(name);
      note('basics', `Renamed to ${name}`);
      consumed.add(sentence);
      continue;
    }

    // Settings-style requests can stack inside one sentence
    // ("add web search and use the fast model"), so they all run before moving on.
    let tuned = false;

    // Hub components: add or remove by name or common synonym
    const hubMatches = matchHubItems(lower);
    if (hubMatches.length > 0 && (REMOVE_VERB.test(lower) || ADD_VERB.test(lower))) {
      const removing = REMOVE_VERB.test(lower);
      for (const item of hubMatches) {
        if (removing) {
          if (removeHubItem(spec, item.id)) note(item.type === 'tool' ? 'tools' : 'components', `Removed ${item.name}`);
        } else {
          const { section } = applyHubItem(spec, item, item.defaultVersion);
          const warn = item.status === 'deprecated' ? ' (deprecated, needs review)' : '';
          note(section, `Added ${item.name} @${item.defaultVersion}${warn}`);
        }
      }
      tuned = true;
    }

    // Tone / style
    const styles: Array<[RegExp, string]> = [
      [/\b(formal|professional)\b/, 'Formal and professional; no slang or filler.'],
      [/\b(friendly|casual|warm|conversational)\b/, 'Friendly and plain-spoken, still precise.'],
      [/\b(concise|shorter|terse|succinct|less verbose)\b/, 'Concise: lead with the answer, keep it short.'],
      [/\b(detailed|thorough|more depth|explain more|verbose)\b/, 'Thorough: explain reasoning and include supporting detail.'],
    ];
    const style = styles.find(([re]) => re.test(lower) && /\b(make|be|more|tone|style|keep|sound|write|respond)\b/.test(lower));
    if (style) {
      spec.systemPrompt = setStyleLine(spec.systemPrompt, style[1]);
      note('instructions', `Style: ${style[1].split(/[;:.]/)[0]}`);
      tuned = true;
    }

    // Model, temperature, tokens
    if (/\b(fast(?:er)?(?: model)?|low[- ]latency|quicker|cheaper)\b/.test(lower) && /\b(model|use|switch|make|faster|quicker)\b/.test(lower)) {
      spec.model = 'example-model-fast';
      note('model', 'Model: example-model-fast');
      tuned = true;
    } else if (/\b(smarter|more capable|better reasoning|balanced model|default model)\b/.test(lower)) {
      spec.model = 'example-model';
      note('model', 'Model: example-model');
      tuned = true;
    }
    const temp = lower.match(/temperature\s*(?:to|=|of|at|:)?\s*(\d*\.?\d+)/);
    if (temp) {
      const v = Math.max(0, Math.min(1, Number(temp[1])));
      spec.temperature = v;
      note('model', `Temperature ${v}`);
      tuned = true;
    } else if (/\b(more creative|less rigid)\b/.test(lower)) {
      spec.temperature = 0.7;
      note('model', 'Temperature 0.7');
      tuned = true;
    } else if (/\b(deterministic|less creative|more precise|consistent answers)\b/.test(lower)) {
      spec.temperature = 0;
      note('model', 'Temperature 0');
      tuned = true;
    }
    const tokens = lower.match(/max(?:imum)?\s*(?:output\s*)?tokens?\s*(?:to|=|of|:)?\s*(\d{3,6})/);
    if (tokens) {
      spec.maxTokens = Math.max(256, Math.min(32768, Number(tokens[1])));
      note('model', `Max tokens ${spec.maxTokens}`);
      tuned = true;
    }
    const port = lower.match(/\bport\s*(?:to|=|:)?\s*(\d{2,5})\b/);
    if (port && Number(port[1]) >= 1 && Number(port[1]) <= 65535) {
      spec.port = Number(port[1]);
      note('runtime', `Port ${spec.port}`);
      tuned = true;
    }
    const registry = sentence.match(/\bregistry\s*(?:to|=|:)?\s*([\w.-]+\.[\w.-]+(?:\/[\w./-]+)?)/i);
    if (registry) {
      spec.targetRegistry = registry[1];
      note('runtime', `Registry ${registry[1]}`);
      tuned = true;
    }
    if (tuned) {
      consumed.add(sentence);
      continue;
    }

    // Approval gates and workflow shape
    if (/\b(approv\w*|sign[- ]?off|human (?:review|in the loop|check))\b/.test(lower)) {
      spec.runtimeProfile = 'workflow';
      if (!spec.workflow.objective) spec.workflow.objective = spec.intent.businessTask || spec.description;
      const before = sentence.match(/\bbefore\s+(.+?)[.!]?$/i);
      const ruleText = before
        ? `Pause for human approval before ${before[1]}`
        : sentenceCase(sentence);
      spec.workflow.rules.push({ id: `rule-${Date.now()}-${spec.workflow.rules.length}`, text: ruleText, isApprovalGate: true });
      note('workflow', `Approval step: ${ruleText}`);
      if (current.runtimeProfile !== 'workflow') note('runtime', 'Profile: Agentic workflow');
      consumed.add(sentence);
      continue;
    }
    const sub = sentence.match(/\bsub-?agents?\b(?:\s+(?:called|named)\s+["“']?([\w\s-]+?)["”']?)?(?:\s+(?:to|that|which|for)\s+(.+))?$/i);
    if (sub) {
      spec.runtimeProfile = 'workflow';
      const name = sub[1] ? sentenceCase(sub[1]).replace(/\b\w/g, (c) => c.toUpperCase()) : `Specialist ${spec.workflow.subagents.length + 1}`;
      spec.workflow.subagents.push({
        id: `sa-${Date.now()}-${spec.workflow.subagents.length}`,
        name,
        responsibility: sub[2] ? sentenceCase(sub[2]) : '',
        instructions: '',
        allowedTools: [],
        allowedSkills: [],
      });
      note('workflow', `Subagent: ${name}`);
      if (current.runtimeProfile !== 'workflow') note('runtime', 'Profile: Agentic workflow');
      consumed.add(sentence);
      continue;
    }
    if (/\b(agentic workflow|multi[- ]step workflow|delegate|supervisor)\b/.test(lower)) {
      spec.runtimeProfile = 'workflow';
      if (!spec.workflow.objective) spec.workflow.objective = spec.intent.businessTask || spec.description;
      note('runtime', 'Profile: Agentic workflow');
      consumed.add(sentence);
      continue;
    }
    if (/\b(standard agent|single loop|simple agent|no workflow)\b/.test(lower)) {
      spec.runtimeProfile = 'standard';
      note('runtime', 'Profile: Standard agent');
      consumed.add(sentence);
      continue;
    }

    // Source publication
    if (/\b(publish|repo(?:sitory)?|github|git)\b/.test(lower)) {
      if (/\b(don'?t|do not|disable|no)\b/.test(lower)) spec.publication.mode = 'disabled';
      else if (/\b(create|new)\b/.test(lower)) spec.publication.mode = 'create_repo';
      else spec.publication.mode = 'existing_repo';
      note('publication', `Source publication: ${spec.publication.mode.replace('_', ' ')}`);
      consumed.add(sentence);
      continue;
    }

    // Prompt variables
    const variable = sentence.match(/\b(?:add|create)\s+(?:an?\s+)?(?:variable|parameter|input)\s+(?:called|named|for)?\s*["'{]*([a-zA-Z_][\w]*)/i);
    if (variable) {
      const key = variable[1].toLowerCase();
      if (!spec.systemPrompt.includes(`{{${key}}}`)) {
        spec.systemPrompt = `${spec.systemPrompt.trimEnd()}\n${sentenceCase(key.replace(/_/g, ' '))}: {{${key}}}`;
        spec.promptVariables[key] = spec.promptVariables[key] ?? '';
      }
      note('instructions', `Variable {{${key}}}`);
      consumed.add(sentence);
      continue;
    }

    // Boundaries: "never ...", "must not ...", "don't ..."
    if (/^(?:(?:it|the agent|they)\s+)?(?:should\s+|must\s+)?(?:never|must not|mustn'?t|should not|shouldn'?t|do not|don'?t|cannot|can'?t|avoid|refuse to)\b/i.test(sentence) || /\bnever\b/.test(lower)) {
      spec.intent.boundaries = appendClause(spec.intent.boundaries, sentenceCase(sentence));
      note('intent', `Boundary: ${sentenceCase(sentence)}`);
      consumed.add(sentence);
      continue;
    }

    // Output format
    if (/\b(return|output|respond|reply|emit|format)\w*\b/.test(lower) || /\b(json|markdown|csv|table)\b/.test(lower)) {
      spec.intent.expectedOutputs = sentenceCase(
        sentence.replace(/^(?:it should |please |make it |have it )/i, '')
      );
      note('intent', `Output: ${spec.intent.expectedOutputs}`);
      consumed.add(sentence);
      continue;
    }

    // Audience
    const audience = sentence.match(/\b(?:it(?:'s| is) for|audience is|callers? (?:is|are)|used by|called by|consumed by)\s+(.+)/i);
    if (audience) {
      spec.intent.audience = sentenceCase(audience[1]);
      note('intent', `Callers: ${spec.intent.audience}`);
      consumed.add(sentence);
      continue;
    }

    // Task changes
    const taskReplace = sentence.match(/\b(?:the task is|its job is|main job is|it should only)\s+(.+)/i);
    if (taskReplace) {
      spec.intent.businessTask = sentenceCase(taskReplace[1]);
      note('intent', 'Task updated');
      consumed.add(sentence);
      continue;
    }
    const taskAdd = sentence.match(/^(?:it should also|also|and also|additionally)\s+(.+)/i);
    if (taskAdd) {
      spec.intent.businessTask = `${spec.intent.businessTask.replace(/[.\s]+$/, '')}. Also ${taskAdd[1].replace(/[.\s]+$/, '')}.`.replace(/^\.\s*/, '');
      note('intent', 'Task extended');
      consumed.add(sentence);
      continue;
    }
  }

  // Anything left over is treated as an explicit behaviour rule, never pasted raw.
  const leftovers = splitSentences(text).filter((s) => !consumed.has(s));
  for (const s of leftovers) {
    spec.systemPrompt = addRule(spec.systemPrompt, s.replace(/^(?:please|make sure (?:that )?|ensure (?:that )?)/i, ''));
    note('instructions', `Rule: ${sentenceCase(s)}`);
  }

  const changed = changes.length > 0;
  const focus = changes[0]?.section ?? null;
  let reply: string;
  if (!changed) {
    reply = 'I could not find anything to change in that. Try "add web search", "never give investment advice", or "return JSON with a summary field".';
  } else if (leftovers.length > 0 && leftovers.length === changes.length) {
    reply = `I added that as a rule in the Instructions. If you meant it as a boundary or output format, start with "never…" or "return…", or undo.`;
  } else {
    reply = changes.length === 1 ? 'Done. Here is what changed:' : `Done. ${changes.length} changes, all editable in the specification:`;
  }

  return { spec, changes, reply, focus, changed };
}
