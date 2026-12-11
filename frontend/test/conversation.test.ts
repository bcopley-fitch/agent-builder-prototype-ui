import { describe, expect, it } from 'vitest';
import { deriveAgentName } from '../src/builder/compileSpec';
import { createInitialSpec } from '../src/builder/fixtures';
import { answerFor, detectCoveredFields, planClarifyingQuestions, selectedHubIds } from '../src/conversation/clarify';
import { detectDomain } from '../src/conversation/domain';
import { interpretFollowUp } from '../src/conversation/followUp';
import { addRule, setStyleLine } from '../src/conversation/instructions';
import { suggestNextSteps } from '../src/conversation/nextSteps';

const SIM_QUESTIONS = [
  'Who is the primary consumer of this headless agent API (internal microservice, batch pipeline, or ops workflow)?',
  'What structured JSON output format and latency target should the /invoke endpoint guarantee?',
  'Which strict boundaries or off-limits actions must the agent refuse or escalate?',
  'Which external tools or data sources (web search, file reader, or internal records) should it request?',
];

function draftSpec() {
  const spec = createInitialSpec();
  spec.name = 'Credit Report Summarizer';
  spec.slug = 'credit-report-summarizer';
  spec.intent.businessTask = 'Summarize credit reports';
  spec.systemPrompt = 'You are Credit Report Summarizer.';
  return spec;
}

describe('deriveAgentName', () => {
  it('names "agent that <verb>s <object>" briefs after the job', () => {
    expect(deriveAgentName('Agent that summarizes credit reports')).toBe('Credit Report Summarizer');
    expect(deriveAgentName('an agent that checks loan covenants')).toBe('Loan Covenant Checker');
  });
});

describe('detectDomain', () => {
  it('recognises credit work and falls back to general', () => {
    expect(detectDomain('summarize issuer credit reports and leverage ratios').key).toBe('credit');
    expect(detectDomain('help me with stuff').key).toBe('general');
  });
});

describe('planClarifyingQuestions', () => {
  it('tailors questions and answers to the brief', () => {
    const cards = planClarifyingQuestions('Agent that summarizes credit reports', 'Credit Report Summarizer', SIM_QUESTIONS);
    expect(cards.length).toBeGreaterThanOrEqual(2);
    expect(cards.length).toBeLessThanOrEqual(4);
    const audience = cards.find((c) => c.field === 'audience')!;
    expect(audience.question).toContain('Credit Report Summarizer');
    expect(audience.options[0].label).toMatch(/credit analysts/i);
    const tools = cards.find((c) => c.field === 'tools')!;
    expect(tools.multiSelect).toBe(true);
    expect(tools.options.some((o) => o.hubId === 'tool-file-reader')).toBe(true);
  });

  it('skips questions the brief already answers', () => {
    const brief =
      'Agent for the credit team that reads PDF filings via the database lookup, returns JSON, and must never assign a rating';
    const covered = detectCoveredFields(brief);
    expect(covered.has('outputs')).toBe(true);
    expect(covered.has('boundaries')).toBe(true);
    const cards = planClarifyingQuestions(brief, 'Credit Agent', SIM_QUESTIONS);
    expect(cards.map((c) => c.field)).not.toContain('outputs');
    expect(cards.map((c) => c.field)).not.toContain('boundaries');
    // Everything answered: no questions at all, the studio drafts directly.
    expect(cards).toHaveLength(0);
  });

  it('keeps unrecognised builder questions verbatim', () => {
    const cards = planClarifyingQuestions('Agent for reports', 'Report Agent', ['What fiscal calendar applies?']);
    expect(cards.some((c) => c.question === 'What fiscal calendar applies?')).toBe(true);
  });

  it('resolves answers: custom text wins, tools map to hub ids', () => {
    const cards = planClarifyingQuestions('Agent that summarizes credit reports', 'Credit Report Summarizer', SIM_QUESTIONS);
    const tools = cards.find((c) => c.field === 'tools')!;
    tools.selected = [tools.options[0].label];
    expect(selectedHubIds(tools)).toEqual([tools.options[0].hubId]);
    const audience = cards.find((c) => c.field === 'audience')!;
    audience.customText = 'Our surveillance desk';
    expect(answerFor(audience)).toBe('Our surveillance desk');
  });
});

describe('interpretFollowUp', () => {
  it('applies several changes from one message', () => {
    const result = interpretFollowUp('Add web search and use the fast model', draftSpec());
    expect(result.spec.tools.map((t) => t.id)).toContain('tool-web-search');
    expect(result.spec.model).toBe('example-model-fast');
    expect(result.changes.length).toBe(2);
  });

  it('routes boundaries, outputs and approvals to the right fields', () => {
    const r1 = interpretFollowUp('Never give investment advice', draftSpec());
    expect(r1.spec.intent.boundaries).toBe('Never give investment advice');
    const r2 = interpretFollowUp('Return JSON with summary and risks fields', draftSpec());
    expect(r2.spec.intent.expectedOutputs).toMatch(/JSON with summary/);
    const r3 = interpretFollowUp('Require approval before sending anything to clients', draftSpec());
    expect(r3.spec.runtimeProfile).toBe('workflow');
    expect(r3.spec.workflow.rules[0]).toMatchObject({
      isApprovalGate: true,
      text: 'Pause for human approval before sending anything to clients',
    });
  });

  it('renames and removes components', () => {
    const withTool = interpretFollowUp('add the file reader', draftSpec()).spec;
    const r = interpretFollowUp('Remove the file reader. Call it Covenant Watch', withTool);
    expect(r.spec.tools).toHaveLength(0);
    expect(r.spec.name).toBe('Covenant Watch');
    expect(r.spec.slug).toBe('covenant-watch');
  });

  it('answers questions without changing the spec', () => {
    const spec = draftSpec();
    const r = interpretFollowUp('What tools does it have?', spec);
    expect(r.changed).toBe(false);
    expect(r.spec).toEqual(spec);
    expect(r.reply).toMatch(/No tools/);
  });

  it('turns unrecognised instructions into a rule, not a raw refinement', () => {
    const r = interpretFollowUp('Mention the reporting period at the top', draftSpec());
    expect(r.spec.systemPrompt).toContain('Additional rules:\n- Mention the reporting period at the top');
    expect(r.spec.systemPrompt).not.toContain('Refinement:');
  });

  it('replaces the style line instead of stacking', () => {
    const once = interpretFollowUp('Make it more formal', draftSpec()).spec;
    const twice = interpretFollowUp('Make responses more concise', once).spec;
    expect(twice.systemPrompt.match(/^Style:/gm)).toHaveLength(1);
    expect(twice.systemPrompt).toMatch(/Style: Concise/);
  });
});

describe('instructions helpers', () => {
  it('keeps rules grouped and the style line last', () => {
    let p = setStyleLine('Base.', 'Formal.');
    p = addRule(p, 'cite pages');
    p = addRule(p, 'flag gaps');
    expect(p).toBe('Base.\n\nAdditional rules:\n- Cite pages\n- Flag gaps\n\nStyle: Formal.');
  });
});

describe('suggestNextSteps', () => {
  it('suggests the biggest gaps first', () => {
    const steps = suggestNextSteps(draftSpec());
    expect(steps[0].label).toMatch(/^Add /);
    expect(steps.map((s) => s.label)).toContain('Add a boundary');
  });
});
