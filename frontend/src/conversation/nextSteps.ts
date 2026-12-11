import type { AgentSpec } from '../builder/types';
import { HUB_CATALOG } from '../hub/catalog';
import { detectDomain } from './domain';
import { getStyleLine } from './instructions';

export interface NextStep {
  label: string;
  /** Sent as a follow-up message when the chip is clicked. */
  prompt: string;
}

/**
 * Suggest the most useful next refinements, based on what the spec is still
 * missing. Shown as one-click chips above the composer.
 */
export function suggestNextSteps(spec: AgentSpec, limit = 3): NextStep[] {
  if (!spec.name && !spec.intent.businessTask) return [];
  const profile = detectDomain(`${spec.intent.businessTask} ${spec.description} ${spec.name}`);
  const steps: NextStep[] = [];
  const lowerBoundaries = spec.intent.boundaries.toLowerCase();

  if (spec.tools.length === 0) {
    const toolId = profile.hubIds.find((id) => HUB_CATALOG.some((c) => c.id === id && c.type === 'tool'));
    const tool = HUB_CATALOG.find((c) => c.id === toolId);
    if (tool) steps.push({ label: `Add ${tool.name}`, prompt: `Add ${tool.name}` });
  }
  if (!spec.intent.boundaries.trim()) {
    steps.push({ label: 'Add a boundary', prompt: profile.boundaries[0] });
  }
  if (!spec.intent.expectedOutputs.trim() || /^structured json/i.test(spec.intent.expectedOutputs)) {
    const out = profile.outputs[0];
    // Keep acronyms like "JSON" intact when lower-casing the first letter.
    const phrased = /^[A-Z]{2}/.test(out) ? out : `${out.charAt(0).toLowerCase()}${out.slice(1)}`;
    steps.push({ label: 'Define the output', prompt: `Return ${phrased}` });
  }
  const riskyTool = spec.tools.some(
    (t) => t.risk === 'high' || t.scopes.some((sc) => /write|post|send|delete|update|mutate/i.test(sc))
  );
  const hasApproval = spec.workflow.rules.some((r) => r.isApprovalGate);
  if ((riskyTool || /approv|human/.test(lowerBoundaries)) && !hasApproval) {
    steps.push({
      label: 'Require human approval',
      prompt: 'Require human approval before any action that changes external systems',
    });
  }
  if (!getStyleLine(spec.systemPrompt)) {
    steps.push({ label: 'Keep answers concise', prompt: 'Make responses more concise' });
  }
  if (spec.model !== 'example-model-fast' && steps.length < limit) {
    steps.push({ label: 'Use the fast model', prompt: 'Use the faster model' });
  }
  return steps.slice(0, limit);
}
