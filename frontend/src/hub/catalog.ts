import type { RiskLevel } from '../builder/types';

export type HubComponentType = 'tool' | 'skill' | 'prompt' | 'agent';
export type HubComponentStatus = 'published' | 'deprecated';

export interface HubCatalogItem {
  id: string;
  type: HubComponentType;
  name: string;
  owner: string;
  status: HubComponentStatus;
  versions: string[];
  defaultVersion: string;
  description: string;
  reasonHint: string;
  keywords: string[];
  // Tool fields
  mcpServer?: string;
  scopes?: string[];
  risk?: RiskLevel;
  // Skill fields
  instructions?: string;
  resources?: Array<{ path: string; kind: string }>;
  // Prompt fields
  promptContent?: string;
  // Collaborator agent fields
  slug?: string;
  endpoint?: string;
}

export const HUB_CATALOG: HubCatalogItem[] = [
  {
    id: 'tool-web-search',
    type: 'tool',
    name: 'Enterprise Web Search',
    owner: 'Platform Search Team',
    status: 'published',
    versions: ['2.1.0', '2.0.1', '1.9.0'],
    defaultVersion: '2.1.0',
    description: 'Read-only web and regulatory filing search over approved external domains.',
    reasonHint: 'Enables verified external web and regulatory lookups.',
    keywords: ['web', 'search', 'research', 'market', 'filing', 'briefing', 'news', 'source', 'citation', 'regulatory'],
    mcpServer: 'mcp://search.platform.internal/web',
    scopes: ['web:search:read', 'citations:resolve'],
    risk: 'low',
  },
  {
    id: 'tool-file-reader',
    type: 'tool',
    name: 'Document & File Reader',
    owner: 'Document Ingestion Core',
    status: 'published',
    versions: ['1.6.2', '1.5.0', '1.2.4'],
    defaultVersion: '1.6.2',
    description: 'Extracts structured text and tables from PDF, DOCX, Markdown, and CSV artifacts.',
    reasonHint: 'Reads contracts, memos, runbooks, and invoice exports cleanly.',
    keywords: ['file', 'document', 'pdf', 'contract', 'policy', 'memo', 'runbook', 'read', 'invoice', 'export', 'clause'],
    mcpServer: 'mcp://docs.platform.internal/reader',
    scopes: ['files:read', 'artifacts:parse'],
    risk: 'medium',
  },
  {
    id: 'tool-data-lookup',
    type: 'tool',
    name: 'Enterprise Data Lookup',
    owner: 'Core Data Platform',
    status: 'published',
    versions: ['3.0.4', '3.0.0', '2.8.1'],
    defaultVersion: '3.0.4',
    description: 'Parameterized read queries against internal ledger, vendor, and telemetry stores.',
    reasonHint: 'Queries internal records, telemetry, or ledger entries safely.',
    keywords: ['data', 'lookup', 'telemetry', 'ledger', 'record', 'query', 'incident', 'alert', 'database', 'vendor', 'reconcile'],
    mcpServer: 'mcp://data.platform.internal/lookup',
    scopes: ['records:read', 'telemetry:query', 'ledger:read'],
    risk: 'high',
  },
  {
    id: 'tool-legacy-webhook',
    type: 'tool',
    name: 'Legacy Webhook Notifier',
    owner: 'Integration Archive',
    status: 'deprecated',
    versions: ['0.9.4', '0.9.0'],
    defaultVersion: '0.9.4',
    description: 'Deprecated outbound webhook emitter; migrate to Event Bus skill where possible.',
    reasonHint: 'Dispatches outbound webhook payloads (deprecated connector).',
    keywords: ['webhook', 'notify', 'escalation', 'legacy'],
    mcpServer: 'mcp://legacy.platform.internal/webhook',
    scopes: ['webhooks:write'],
    risk: 'high',
  },
  {
    id: 'skill-summarising',
    type: 'skill',
    name: 'Structured Executive Summarising',
    owner: 'Applied Reasoning Group',
    status: 'published',
    versions: ['1.4.0', '1.3.1', '1.1.0'],
    defaultVersion: '1.4.0',
    description: 'Distills multi-document evidence into concise, citation-backed JSON summaries.',
    reasonHint: 'Produces consistent, citation-backed structured summaries.',
    keywords: ['summary', 'summarize', 'summarise', 'synthes', 'brief', 'triage', 'report', 'digest', 'review', 'clause'],
    instructions:
      'Summarize findings in concise bullet points backed strictly by tool evidence. Never invent unsupported claims.',
    resources: [{ path: 'skills/summarising/rubric.md', kind: 'rubric' }],
  },
  {
    id: 'skill-anomaly-check',
    type: 'skill',
    name: 'Policy & Anomaly Validation',
    owner: 'Risk Engineering',
    status: 'published',
    versions: ['2.0.0', '1.8.3'],
    defaultVersion: '2.0.0',
    description: 'Applies deterministic threshold checks and policy deviation scoring before emission.',
    reasonHint: 'Flags policy deviations and quantitative mismatches.',
    keywords: ['policy', 'compliance', 'audit', 'anomaly', 'reconcile', 'deviation', 'check', 'risk', 'contract'],
    instructions:
      'Compare observed fields against policy baselines and flag deviations with severity and source references.',
    resources: [{ path: 'skills/policy-check/schema.json', kind: 'schema' }],
  },
  {
    id: 'prompt-report-template',
    type: 'prompt',
    name: 'JSON Report Template Prompt',
    owner: 'Platform Standards',
    status: 'published',
    versions: ['1.2.1', '1.0.0'],
    defaultVersion: '1.2.1',
    description: 'Reusable output contract framing executive summary, findings array, and confidence notes.',
    reasonHint: 'Standardizes structured JSON output fields across API callers.',
    keywords: ['report', 'json', 'template', 'output', 'brief', 'format', 'summary', 'schema', 'compliance'],
    promptContent:
      'Return a valid JSON object containing summary, findings (array of {title, severity, evidence}), and open_questions.',
  },
  {
    id: 'agent-citation-verifier',
    type: 'agent',
    name: 'Citation & Fact Verifier Agent',
    owner: 'Trust & Verification Team',
    status: 'published',
    versions: ['1.3.0', '1.2.0'],
    defaultVersion: '1.3.0',
    description: 'Headless specialist agent that verifies claims against retrieved source passages.',
    reasonHint: 'Cross-checks drafted findings against retrieved source passages.',
    keywords: ['verify', 'citation', 'fact', 'research', 'compliance', 'audit', 'legal', 'triage', 'reconcile'],
    slug: 'citation-verifier-agent',
    endpoint: 'https://agents.platform.internal/citation-verifier/v1/invoke',
  },
];
