/**
 * Domain profiles let the studio ask questions and offer answers that fit what
 * the user is actually building, instead of one generic list for every agent.
 * Detection is keyword based and isolated here so it can be swapped for a
 * server-side classifier later.
 */

export interface DomainProfile {
  key: string;
  /** Short noun phrase used in question copy ("credit analysis"). */
  label: string;
  keywords: string[];
  audiences: string[];
  outputs: string[];
  boundaries: string[];
  /** Hub component ids that usually fit this domain, best first. */
  hubIds: string[];
}

export const DOMAIN_PROFILES: DomainProfile[] = [
  {
    key: 'credit',
    label: 'credit analysis',
    keywords: [
      'credit', 'rating', 'issuer', 'bond', 'loan', 'covenant', 'default', 'leverage',
      'financial statement', 'balance sheet', 'earnings', '10-k', '10-q', 'sovereign', 'obligor', 'ratio',
    ],
    audiences: [
      'Credit analysts through an internal research tool',
      'Rating committee preparation pipeline',
      'Portfolio surveillance batch job',
    ],
    outputs: [
      'JSON summary: key metrics, rating drivers, risks, and source page citations',
      'Analyst-ready memo in Markdown with a short executive summary',
      'Alert payload when a metric breaches a threshold',
    ],
    boundaries: [
      'Never assign or change a rating, only summarise evidence for an analyst',
      'Cite the source document and page for every figure, never estimate',
      'Flag missing or inconsistent data instead of filling gaps',
    ],
    hubIds: ['tool-file-reader', 'tool-data-lookup', 'skill-summarising', 'agent-citation-verifier'],
  },
  {
    key: 'documents',
    label: 'document review',
    keywords: ['contract', 'policy', 'clause', 'legal', 'agreement', 'compliance', 'procurement', 'redline', 'nda'],
    audiences: [
      'Legal operations intake pipeline',
      'Reviewers through an internal document portal',
      'Automated contract intake webhook',
    ],
    outputs: [
      'JSON report: risk level, flagged clauses with citations, suggested redlines',
      'Short Markdown review note for a human reviewer',
      'Pass / needs-review decision with reasons',
    ],
    boundaries: [
      'Read-only analysis, never approve or sign anything',
      'Quote exact clause text for every finding',
      'Escalate anything outside the policy baseline to a human',
    ],
    hubIds: ['tool-file-reader', 'skill-anomaly-check', 'prompt-report-template', 'agent-citation-verifier'],
  },
  {
    key: 'incident',
    label: 'incident response',
    keywords: ['incident', 'alert', 'outage', 'on-call', 'oncall', 'runbook', 'telemetry', 'log', 'sre', 'pager', 'monitor'],
    audiences: [
      'On-call engineers via the incident channel',
      'Alert router webhook',
      'Incident management API',
    ],
    outputs: [
      'Triage JSON: severity, probable cause, affected services, next checks',
      'Short escalation summary for a human responder',
      'Runbook step list with links',
    ],
    boundaries: [
      'Never restart, roll back, or change infrastructure',
      'Escalate SEV1/SEV2 to a human immediately',
      'Only reference telemetry returned by tools',
    ],
    hubIds: ['tool-data-lookup', 'tool-file-reader', 'skill-summarising'],
  },
  {
    key: 'research',
    label: 'research',
    keywords: ['research', 'market', 'news', 'competitor', 'briefing', 'filing', 'intelligence', 'trend', 'sector'],
    audiences: [
      'Strategy team through a weekly briefing job',
      'Analysts asking ad-hoc questions via an internal API',
      'Downstream report generator',
    ],
    outputs: [
      'Executive brief: summary, key signals, verified citations',
      'JSON list of findings with source URLs and confidence',
      'Comparison table across companies or sectors',
    ],
    boundaries: [
      'Cite only sources returned by tools, never invent statistics',
      'Say clearly when evidence is thin or conflicting',
      'Stay within approved external domains',
    ],
    hubIds: ['tool-web-search', 'tool-file-reader', 'skill-summarising', 'agent-citation-verifier'],
  },
  {
    key: 'reconciliation',
    label: 'reconciliation',
    keywords: ['invoice', 'ledger', 'reconcile', 'reconciliation', 'transaction', 'payment', 'accounting', 'journal'],
    audiences: [
      'Finance operations batch scheduler',
      'Accounting team review queue',
      'ERP integration webhook',
    ],
    outputs: [
      'JSON: matched count, discrepancies, proposed adjustments',
      'Exception report for a human approver',
      'Reconciliation status per batch',
    ],
    boundaries: [
      'Never post adjustments without human approval',
      'Read-only access to ledgers',
      'Stop and report when totals do not balance',
    ],
    hubIds: ['tool-data-lookup', 'tool-file-reader', 'skill-anomaly-check'],
  },
  {
    key: 'support',
    label: 'customer support',
    keywords: ['ticket', 'customer', 'support', 'inquiry', 'email', 'faq', 'helpdesk', 'complaint', 'chat'],
    audiences: [
      'Support agents inside the helpdesk',
      'Ticket intake webhook',
      'Customer-facing chat (via a reviewed API)',
    ],
    outputs: [
      'Suggested reply draft plus category and priority',
      'JSON triage: intent, urgency, routing team',
      'Short summary of the customer history',
    ],
    boundaries: [
      'Draft only, a human sends every reply',
      'Never promise refunds, credits, or timelines',
      'Do not expose other customers’ data',
    ],
    hubIds: ['tool-data-lookup', 'skill-summarising', 'prompt-report-template'],
  },
];

export const GENERIC_PROFILE: DomainProfile = {
  key: 'general',
  label: 'general',
  keywords: [],
  audiences: [
    'Another internal service calling its HTTP API',
    'People through an internal tool or chat',
    'A scheduled batch job',
  ],
  outputs: [
    'Structured JSON with a fixed schema',
    'Short plain-language summary',
    'Markdown report with sections and citations',
  ],
  boundaries: [
    'Read-only, never change external systems',
    'Ask a human before any action with side effects',
    'Only use information returned by tools, never guess',
  ],
  hubIds: ['tool-web-search', 'tool-file-reader', 'tool-data-lookup', 'skill-summarising'],
};

/** Pick the best matching profile, or the generic one when nothing stands out. */
export function detectDomain(text: string): DomainProfile {
  const lower = text.toLowerCase();
  let best: DomainProfile = GENERIC_PROFILE;
  let bestScore = 0;
  for (const profile of DOMAIN_PROFILES) {
    let score = 0;
    for (const kw of profile.keywords) {
      if (lower.includes(kw)) score += kw.includes(' ') ? 2 : 1;
    }
    if (score > bestScore) {
      best = profile;
      bestScore = score;
    }
  }
  return best;
}
