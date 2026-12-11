import type { AgentSpec } from './types';

export interface StarterExample {
  id: string;
  label: string;
  prompt: string;
  seedSpec: Partial<AgentSpec>;
}

export const STARTER_EXAMPLES: StarterExample[] = [
  {
    id: 'policy-reviewer',
    label: 'Policy compliance reviewer',
    prompt:
      'Build a headless compliance review agent that checks incoming vendor contracts against internal procurement policies, flags deviations with exact clause citations, and outputs structured JSON risk summaries for legal ops.',
    seedSpec: {
      name: 'Policy Compliance Reviewer',
      slug: 'policy-compliance-reviewer',
      description:
        'Evaluates procurement contracts against policy rules and emits structured clause-level risk JSON.',
      intent: {
        businessTask:
          'Analyze vendor contract drafts against procurement policy rules and return structured clause citations with severity classifications.',
        audience: 'Legal operations pipeline and automated contract intake webhook',
        expectedOutputs: 'JSON report containing risk_level, flagged_clauses[], and recommended_redlines[]',
        boundaries: 'Read-only analysis; never approve contracts or commit legal sign-off autonomously.',
      },
      systemPrompt:
        'You are a headless compliance review service. Compare {{document_type}} payloads against {{policy_baseline}} and emit strict JSON.',
      promptVariables: {
        document_type: 'vendor MSA',
        policy_baseline: 'procurement-v4',
      },
    },
  },
  {
    id: 'incident-triage',
    label: 'Incident triage responder',
    prompt:
      'Create an incident triage service that ingests alert payloads, looks up recent service telemetry and runbook files, correlates probable root causes, and prepares an escalation summary for on-call engineers.',
    seedSpec: {
      name: 'Incident Triage Responder',
      slug: 'incident-triage-responder',
      description:
        'Correlates production alert payloads with runbooks and telemetry to draft root-cause triage summaries.',
      intent: {
        businessTask:
          'Ingest alert webhook payloads, inspect runbooks and recent telemetry records, and classify incident severity and probable root cause.',
        audience: 'On-call SRE escalation router and incident management API',
        expectedOutputs: 'Structured triage JSON with severity, probable_cause, affected_services[], and next_checks[]',
        boundaries: 'Never restart production workloads or mutate infrastructure state; escalate destructive actions.',
      },
      systemPrompt:
        'Triage incoming alerts for environment {{environment}} using severity rubric {{severity_scale}}.',
      promptVariables: {
        environment: 'production',
        severity_scale: 'SEV1-SEV4',
      },
    },
  },
  {
    id: 'research-synthesizer',
    label: 'Market research synthesizer',
    prompt:
      'Design a research synthesizer agent that searches public regulatory filings and web briefings, reads attached analyst memos, and generates a concise executive intelligence brief with source citations.',
    seedSpec: {
      name: 'Market Research Synthesizer',
      slug: 'market-research-synthesizer',
      description:
        'Synthesizes web briefings and internal memos into cited executive intelligence reports via HTTP API.',
      intent: {
        businessTask:
          'Gather public briefings and internal memo files for a target sector and produce a concise, cited executive brief.',
        audience: 'Strategy automation pipeline and weekly briefing generator',
        expectedOutputs: 'Structured brief with executive_summary, key_signals[], and verified_citations[]',
        boundaries: 'Cite only verified sources returned by tools; never fabricate statistics or citations.',
      },
      systemPrompt:
        'Synthesize sector intelligence for {{sector_focus}} covering the last {{lookback_days}} days.',
      promptVariables: {
        sector_focus: 'enterprise infrastructure',
        lookback_days: '30',
      },
    },
  },
  {
    id: 'data-reconciler',
    label: 'Multi-step ledger reconciler',
    prompt:
      'Build an agentic workflow service that reconciles invoice exports with ledger records, delegates anomaly inspection to specialist subagents, and pauses for human approval before posting adjustment entries.',
    seedSpec: {
      name: 'Ledger Reconciliation Workflow',
      slug: 'ledger-reconciliation-workflow',
      description:
        'Supervisor workflow agent that reconciles invoice exports with ledger records and enforces human approval before adjustments.',
      runtimeProfile: 'workflow',
      intent: {
        businessTask:
          'Compare batch invoice exports against ledger entries, investigate discrepancies with specialist subagents, and stage adjustment proposals.',
        audience: 'Finance operations batch scheduler',
        expectedOutputs: 'Reconciliation ledger JSON with matched_count, discrepancies[], and pending_approvals[]',
        boundaries: 'Never post financial adjustments without an explicit platform human approval checkpoint.',
      },
      systemPrompt:
        'Reconcile batch {{batch_id}} for fiscal period {{fiscal_period}} and halt before any mutation.',
      promptVariables: {
        batch_id: 'INV-2026-Q4',
        fiscal_period: '2026-Q4',
      },
    },
  },
];

export const MOCK_REPOSITORIES = [
  {
    name: 'platform-agents/compliance-services',
    branches: ['main', 'staging', 'release/v1'],
  },
  {
    name: 'platform-agents/ops-automation',
    branches: ['main', 'develop'],
  },
  {
    name: 'platform-agents/research-pipelines',
    branches: ['main', 'canary'],
  },
];

export function createInitialSpec(): AgentSpec {
  return {
    intent: {
      businessTask: '',
      audience: '',
      expectedOutputs: '',
      boundaries: '',
    },
    name: '',
    slug: '',
    description: '',
    systemPrompt: '',
    promptVariables: {},
    model: 'example-model',
    temperature: 0.2,
    maxTokens: 4096,
    runtimeProfile: 'standard',
    targetRegistry: 'registry.example.com/agents',
    port: 8000,
    workflow: {
      objective: '',
      inputContract: '',
      outputContract: '',
      completionCriteria: '',
      rules: [],
      subagents: [],
      budgets: {
        maxDelegationDepth: 2,
        concurrency: 3,
        timeLimitSeconds: 300,
        spendLimitUsd: 2.5,
      },
    },
    tools: [],
    skills: [],
    collaboratorAgents: [],
    prompts: [],
    publication: {
      mode: 'disabled',
      repository: MOCK_REPOSITORIES[0].name,
      branch: MOCK_REPOSITORIES[0].branches[0],
      newRepoName: '',
      status: 'not_requested',
    },
  };
}

export function getBackendFileTree(slug: string): Array<{ path: string; description: string }> {
  const safeSlug = slug || 'custom-agent';
  return [
    { path: 'AGENTS.md', description: 'Agent contract, instructions, and requested capability manifest' },
    { path: 'README.md', description: 'Service overview, /health & /invoke endpoints, container usage' },
    { path: 'pyproject.toml', description: 'Python 3.11+ package manifest (FastAPI, Pydantic, httpx)' },
    { path: 'Dockerfile', description: 'Platform-approved Python container definition' },
    { path: 'src/__init__.py', description: 'Agent service package marker' },
    { path: 'src/main.py', description: 'FastAPI headless HTTP entrypoint (/health, /invoke)' },
    { path: 'src/agent.py', description: 'Agent execution loop and variable binding' },
    { path: 'tests/test_agent.py', description: 'Pytest smoke tests for container endpoints' },
    { path: `${safeSlug}-config/agent.json`, description: 'Locked build configuration snapshot' },
    { path: `${safeSlug}-config/capabilities.json`, description: 'Declared tool scopes and risk review manifest' },
  ];
}
