import { describe, expect, it } from 'vitest';
import { compileSpec, deriveAgentName } from '../src/builder/compileSpec';
import { createInitialSpec } from '../src/builder/fixtures';

const SERVICE_DEFINED_KEYS = [
  'name',
  'slug',
  'description',
  'model',
  'language',
  'systemPrompt',
  'promptVariables',
  'tools',
  'collaboratorAgents',
  'skills',
  'containerConfig',
].sort();

describe('compileSpec', () => {
  it('emits strictly service-defined keys and omits publication from configuration', () => {
    const spec = createInitialSpec();
    spec.name = 'Policy Audit Service';
    spec.slug = 'policy-audit-service';
    spec.description = 'Audits policy docs';
    spec.intent = {
      businessTask: 'Check vendor compliance',
      audience: 'Legal ops API',
      expectedOutputs: 'JSON findings',
      boundaries: 'Read-only',
    };
    spec.systemPrompt = 'Inspect {{doc_id}}';
    spec.promptVariables = { doc_id: 'DOC-1' };
    spec.publication.mode = 'existing_repo';
    spec.tools.push({
      id: 'tool-web-search',
      name: 'Enterprise Web Search',
      mcpServer: 'mcp://search.platform.internal/web',
      scopes: ['web:search:read'],
      risk: 'low',
      hubVersion: '2.1.0',
    });

    const { message, configuration } = compileSpec(spec);

    expect(Object.keys(configuration).sort()).toEqual(SERVICE_DEFINED_KEYS);
    expect(configuration.tools[0].id).toBe('tool-web-search@2.1.0');
    expect(configuration.systemPrompt).toContain('Check vendor compliance');
    expect(message).toContain('langgraph-workflow');
    expect(message).toContain('No GitHub deployment (deliver a ZIP)');
  });

  it('selects deepagents-hybrid when workflow has rules and converts rules/subagents into skills', () => {
    const spec = createInitialSpec();
    spec.name = 'Workflow Supervisor';
    spec.slug = 'workflow-supervisor';
    spec.systemPrompt = 'Coordinate tasks';
    spec.runtimeProfile = 'workflow';
    spec.workflow.objective = 'Reconcile invoices';
    spec.workflow.rules = [
      { id: 'r1', text: 'Pause before posting adjustment', isApprovalGate: true },
    ];
    spec.workflow.subagents = [
      {
        id: 's1',
        name: 'Ledger Auditor',
        responsibility: 'Inspect anomalies',
        instructions: 'Compare totals',
        allowedTools: ['tool-data-lookup'],
        allowedSkills: ['skill-anomaly-check'],
      },
    ];

    const { message, configuration } = compileSpec(spec);
    expect(message).toContain('deepagents-hybrid');
    expect(configuration.skills.some((s) => s.instructions.includes('Human approval required'))).toBe(
      true
    );
    expect(configuration.skills.some((s) => s.name === 'Subagent: Ledger Auditor')).toBe(true);
  });

  it('selects deepagents-autonomous when workflow has no ordered rules', () => {
    const spec = createInitialSpec();
    spec.name = 'Autonomous Workflow';
    spec.slug = 'autonomous-workflow';
    spec.systemPrompt = 'Plan dynamically';
    spec.runtimeProfile = 'workflow';
    spec.workflow.rules = [];

    const { message } = compileSpec(spec);
    expect(message).toContain('deepagents-autonomous');
  });
});

describe('deriveAgentName', () => {
  it('extracts a clean agent name from conversational prompts', () => {
    expect(deriveAgentName('build an weather agent that gets the weather at a location I ask')).toBe(
      'Weather Agent'
    );
    expect(
      deriveAgentName('Build a headless compliance review agent that checks vendor contracts')
    ).toBe('Compliance Review Agent');
    expect(
      deriveAgentName('Create an incident triage service that ingests alert payloads')
    ).toBe('Incident Triage Service');
  });

  it('never ends a derived name on trailing prepositions', () => {
    expect(deriveAgentName('Synthesize multi-source research into JSON')).not.toMatch(/\bInto$/i);
  });
});
