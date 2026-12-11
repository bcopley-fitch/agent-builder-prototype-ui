import type { AgentSpec, BuilderConfiguration } from './types';

export const PLATFORM_BASE_IMAGE = 'python:3.11-slim-platform';

function toPinnedId(id: string, version?: string): string {
  const cleanId = id.trim() || 'component';
  if (!version) return cleanId;
  if (cleanId.includes('@')) return cleanId;
  return `${cleanId}@${version}`;
}

export function toKebabSlug(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'untitled-agent';
}

const STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'for',
  'of',
  'to',
  'in',
  'on',
  'at',
  'by',
  'with',
  'from',
  'into',
  'about',
  'that',
  'which',
  'who',
  'where',
  'when',
  'i',
  'me',
  'my',
  'we',
  'our',
  'you',
  'your',
  'it',
  'its',
]);

function titleCaseWord(word: string): string {
  if (!word) return '';
  if (word.toUpperCase() === word && word.length <= 4 && /[A-Z]/.test(word)) {
    return word;
  }
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

const ACTOR_OVERRIDES: Record<string, string> = {
  analyze: 'Analyzer',
  analyse: 'Analyser',
  triage: 'Triage Agent',
  monitor: 'Monitor',
  answer: 'Assistant',
  help: 'Assistant',
  route: 'Router',
};

/** "summarizes" -> "Summarizer", "checks" -> "Checker". */
function toActorNoun(verb: string): string | null {
  let base = verb.toLowerCase();
  if (base.length < 3) return null;
  if (base.endsWith('ies')) base = `${base.slice(0, -3)}y`;
  else if (/(?:ss|sh|ch|x|z)es$/.test(base)) base = base.slice(0, -2);
  else if (base.endsWith('s') && !base.endsWith('ss')) base = base.slice(0, -1);
  if (ACTOR_OVERRIDES[base]) return ACTOR_OVERRIDES[base];
  if (base.endsWith('e')) return `${base}r`;
  if (base.endsWith('y')) return `${base.slice(0, -1)}ier`;
  return `${base}er`;
}

function singularize(word: string): string {
  if (/ies$/i.test(word)) return word.replace(/ies$/i, 'y');
  if (/(?:ss|us|is)$/i.test(word)) return word;
  if (/s$/i.test(word) && word.length > 3) return word.slice(0, -1);
  return word;
}

export function deriveAgentName(rawText: string): string {
  const normalized = rawText
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return 'Custom Agent';

  // Strip common conversational command prefixes
  let stripped = normalized;
  for (let i = 0; i < 4; i += 1) {
    const next = stripped
      .replace(
        /^(?:please|help me|i want to|i need to|can you|could you|let'?s|i'?d like to)\s+/i,
        ''
      )
      .replace(/^(?:build|create|make|design|write|generate|draft|set up|setup|ask)\s+(?:me\s+)?/i, '')
      .replace(/^(?:an?|the)\s+/i, '')
      .replace(/^(?:headless|python|enterprise|new)\s+/i, '')
      .trim();
    if (next === stripped) break;
    stripped = next;
  }

  // Prefer "<topic> <role>" when an explicit role noun appears near the beginning
  const roleMatch = stripped.match(
    /^((?:[a-zA-Z0-9-]+\s+){0,3}[a-zA-Z0-9-]+)\s+(agent|service|assistant|bot|responder|reviewer|synthesizer|reconciler|workflow|router|analyzer)\b/i
  );
  if (roleMatch) {
    const prefixWords = roleMatch[1]
      .split(/\s+/)
      .filter((w) => w && !STOPWORDS.has(w.toLowerCase()));
    const roleWord = roleMatch[2];
    const combined = [...prefixWords.slice(-3), roleWord];
    if (combined.length >= 2) {
      return combined.map(titleCaseWord).join(' ');
    }
  }

  // "Agent that summarizes credit reports" -> "Credit Report Summarizer"
  const actorMatch = stripped.match(
    /^(?:(?:an?|the)\s+)?(?:agent|service|assistant|bot|tool)\s+(?:that|which|to|for)\s+([a-zA-Z]+)\s+((?:[a-zA-Z0-9-]+\s*){1,3})/i
  );
  if (actorMatch) {
    const actor = toActorNoun(actorMatch[1]);
    const objectWords = actorMatch[2]
      .trim()
      .split(/\s+/)
      .filter((w) => !STOPWORDS.has(w.toLowerCase()))
      .slice(0, 2);
    if (actor && objectWords.length > 0) {
      objectWords[objectWords.length - 1] = singularize(objectWords[objectWords.length - 1]);
      return [...objectWords, actor].map(titleCaseWord).join(' ');
    }
  }

  // Otherwise take the core noun/verb phrase before subordinate clauses
  const clause = stripped.split(/\b(?:that|which|where|when|while|so|because)\b/i)[0] ?? stripped;
  const words = clause.split(/\s+/).filter(Boolean);
  while (words.length > 0 && STOPWORDS.has(words[0].toLowerCase())) {
    words.shift();
  }
  const picked = words.slice(0, 4);
  while (picked.length > 1 && STOPWORDS.has(picked[picked.length - 1].toLowerCase())) {
    picked.pop();
  }

  if (picked.length === 0 || (picked.length === 1 && /^(?:ask|agent)$/i.test(picked[0]))) {
    return 'Custom Agent';
  }
  return picked.map(titleCaseWord).join(' ');
}

export function extractPromptVariables(text: string): string[] {
  const found = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) found.add(match[1]);
  }
  return Array.from(found);
}

export function composeSystemPrompt(spec: AgentSpec): string {
  const sections: string[] = [];

  const { businessTask, audience, expectedOutputs, boundaries } = spec.intent;
  const intentParts: string[] = [];
  if (businessTask.trim()) intentParts.push(`Task: ${businessTask.trim()}`);
  if (audience.trim()) intentParts.push(`Audience: ${audience.trim()}`);
  if (expectedOutputs.trim()) intentParts.push(`Expected outputs: ${expectedOutputs.trim()}`);
  if (boundaries.trim()) intentParts.push(`Boundaries: ${boundaries.trim()}`);

  if (intentParts.length > 0) {
    sections.push(`## Agent Intent\n${intentParts.join('\n')}`);
  }

  if (spec.systemPrompt.trim()) {
    sections.push(spec.systemPrompt.trim());
  }

  if (spec.prompts.length > 0) {
    const promptNotes = spec.prompts
      .map((p) => `- ${toPinnedId(p.id, p.hubVersion)} (${p.name}): ${p.content.trim()}`)
      .join('\n');
    sections.push(`## Attached Prompt Templates\n${promptNotes}`);
  }

  if (spec.runtimeProfile === 'workflow') {
    const wfParts: string[] = [];
    if (spec.workflow.objective.trim()) {
      wfParts.push(`Objective: ${spec.workflow.objective.trim()}`);
    }
    if (spec.workflow.inputContract.trim()) {
      wfParts.push(`Input contract: ${spec.workflow.inputContract.trim()}`);
    }
    if (spec.workflow.outputContract.trim()) {
      wfParts.push(`Output contract: ${spec.workflow.outputContract.trim()}`);
    }
    if (spec.workflow.completionCriteria.trim()) {
      wfParts.push(`Completion criteria: ${spec.workflow.completionCriteria.trim()}`);
    }
    if (wfParts.length > 0) {
      sections.push(`## Orchestrator Workflow Contracts\n${wfParts.join('\n')}`);
    }
  }

  return sections.join('\n\n').trim();
}

export function compileSpec(spec: AgentSpec): {
  message: string;
  configuration: BuilderConfiguration;
} {
  const slug = toKebabSlug(spec.slug || spec.name);

  const profileName =
    spec.runtimeProfile === 'standard'
      ? 'langgraph-workflow'
      : spec.workflow.rules.length > 0
        ? 'deepagents-hybrid'
        : 'deepagents-autonomous';

  const workflowRuleSkills =
    spec.runtimeProfile === 'workflow'
      ? spec.workflow.rules
          .filter((r) => r.text.trim().length > 0)
          .map((rule, index) => ({
            id: `workflow-rule-${index + 1}`,
            name: rule.isApprovalGate
              ? `Approval Gate ${index + 1}`
              : `Workflow Step ${index + 1}`,
            instructions: rule.isApprovalGate
              ? `[Human approval required — enforced by platform] ${rule.text.trim()}`
              : rule.text.trim(),
            resources: [],
          }))
      : [];

  const subagentSkills =
    spec.runtimeProfile === 'workflow'
      ? spec.workflow.subagents
          .filter((sa) => sa.name.trim().length > 0)
          .map((sa, index) => ({
            id: `subagent-delegation-${toKebabSlug(sa.name || String(index + 1))}`,
            name: `Subagent: ${sa.name.trim()}`,
            instructions: [
              sa.responsibility.trim() ? `Responsibility: ${sa.responsibility.trim()}` : '',
              sa.instructions.trim() ? `Instructions: ${sa.instructions.trim()}` : '',
              sa.allowedTools.length > 0 ? `Allowed tools: ${sa.allowedTools.join(', ')}` : '',
              sa.allowedSkills.length > 0 ? `Allowed skills: ${sa.allowedSkills.join(', ')}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
            resources: [],
          }))
      : [];

  const configuration: BuilderConfiguration = {
    name: spec.name.trim() || 'Untitled Agent',
    slug,
    description: spec.description.trim() || spec.intent.businessTask.trim() || 'Headless enterprise AI agent service.',
    model: spec.model,
    language: 'python',
    systemPrompt: composeSystemPrompt(spec),
    promptVariables: { ...spec.promptVariables },
    tools: spec.tools.map((tool) => ({
      id: toPinnedId(tool.id, tool.hubVersion),
      name: tool.name,
      mcpServer: tool.mcpServer,
      scopes: [...tool.scopes],
      risk: tool.risk,
    })),
    collaboratorAgents: spec.collaboratorAgents.map((agent) => ({
      id: toPinnedId(agent.id, agent.hubVersion),
      slug: agent.slug,
      name: agent.name,
      version: agent.version,
      endpoint: agent.endpoint,
    })),
    skills: [
      ...spec.skills.map((skill) => ({
        id: toPinnedId(skill.id, skill.hubVersion),
        name: skill.name,
        instructions: skill.instructions,
        resources: skill.resources.map((r) => ({ path: r.path, kind: r.kind })),
      })),
      ...workflowRuleSkills,
      ...subagentSkills,
    ],
    containerConfig: {
      baseImage: PLATFORM_BASE_IMAGE,
      targetRegistry: spec.targetRegistry.trim() || 'registry.example.com/agents',
      port: Number.isFinite(spec.port) ? spec.port : 8000,
    },
  };

  const briefLines: string[] = [
    `Build a headless Python AI agent service named "${configuration.name}" (${slug}) using runtime profile ${profileName}.`,
    `No GitHub deployment (deliver a ZIP).`,
  ];

  if (spec.runtimeProfile === 'workflow') {
    const { budgets, subagents } = spec.workflow;
    briefLines.push(
      `Execution budgets: max delegation depth ${budgets.maxDelegationDepth}, max concurrency ${budgets.concurrency}, time limit ${budgets.timeLimitSeconds}s, spend limit $${budgets.spendLimitUsd}.`
    );
    if (subagents.length > 0) {
      briefLines.push(
        `Specialist subagents: ${subagents.map((s) => `${s.name} (${s.responsibility || 'specialist'})`).join('; ')}.`
      );
    }
  }

  const message = `${briefLines.join(' ')}\n\nCreate an agent from this configuration:\n${JSON.stringify(configuration, null, 2)}`;

  return { message, configuration };
}
