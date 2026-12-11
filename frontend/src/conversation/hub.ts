import { toKebabSlug } from '../builder/compileSpec';
import type { AgentSpec } from '../builder/types';
import type { HubCatalogItem } from '../hub/catalog';

export type SpecSection =
  | 'intent'
  | 'basics'
  | 'instructions'
  | 'workflow'
  | 'tools'
  | 'components'
  | 'publication'
  | 'model'
  | 'runtime';

/** Pin a Hub component into the spec (mutates and returns the draft). */
export function applyHubItem(
  draft: AgentSpec,
  item: HubCatalogItem,
  pinnedVersion: string
): { spec: AgentSpec; section: SpecSection } {
  const deprecated = item.status === 'deprecated';
  if (item.type === 'tool') {
    draft.tools = [
      ...draft.tools.filter((t) => t.id !== item.id),
      {
        id: item.id,
        name: item.name,
        mcpServer: item.mcpServer ?? '',
        scopes: [...(item.scopes ?? [])],
        risk: item.risk ?? 'low',
        hubVersion: pinnedVersion,
        deprecated,
      },
    ];
    return { spec: draft, section: 'tools' };
  }
  if (item.type === 'skill') {
    draft.skills = [
      ...draft.skills.filter((s) => s.id !== item.id),
      {
        id: item.id,
        name: item.name,
        instructions: item.instructions ?? '',
        resources: [...(item.resources ?? [])],
        hubVersion: pinnedVersion,
        deprecated,
      },
    ];
  } else if (item.type === 'agent') {
    draft.collaboratorAgents = [
      ...draft.collaboratorAgents.filter((a) => a.id !== item.id),
      {
        id: item.id,
        slug: item.slug ?? toKebabSlug(item.name),
        name: item.name,
        version: Number.parseInt(pinnedVersion.split('.')[0] ?? '1', 10) || 1,
        endpoint: item.endpoint ?? 'https://agents.example.com/v1/invoke',
        hubVersion: pinnedVersion,
        deprecated,
      },
    ];
  } else if (item.type === 'prompt') {
    draft.prompts = [
      ...draft.prompts.filter((p) => p.id !== item.id),
      {
        id: item.id,
        name: item.name,
        content: item.promptContent ?? '',
        hubVersion: pinnedVersion,
        deprecated,
      },
    ];
  }
  return { spec: draft, section: 'components' };
}

/** Remove a component by id from whichever list holds it. Returns true when something was removed. */
export function removeHubItem(draft: AgentSpec, id: string): boolean {
  const before =
    draft.tools.length + draft.skills.length + draft.collaboratorAgents.length + draft.prompts.length;
  draft.tools = draft.tools.filter((t) => t.id !== id);
  draft.skills = draft.skills.filter((s) => s.id !== id);
  draft.collaboratorAgents = draft.collaboratorAgents.filter((a) => a.id !== id);
  draft.prompts = draft.prompts.filter((p) => p.id !== id);
  const after =
    draft.tools.length + draft.skills.length + draft.collaboratorAgents.length + draft.prompts.length;
  return after < before;
}

export function selectedComponentIds(spec: AgentSpec): string[] {
  return [
    ...spec.tools.map((t) => t.id),
    ...spec.skills.map((s) => s.id),
    ...spec.collaboratorAgents.map((a) => a.id),
    ...spec.prompts.map((p) => p.id),
  ];
}
