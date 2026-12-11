import type { AgentSpec } from '../builder/types';
import type { DomainProfile } from './domain';

/**
 * Instructions are the agent's behaviour rules. Intent (task, callers, output,
 * boundaries) is composed in front of them at compile time, so the draft here
 * does not repeat it.
 */
export function draftInstructions(spec: AgentSpec, profile: DomainProfile): string {
  const role = profile.key === 'general' ? 'a headless agent service' : `a headless ${profile.label} agent service`;
  return [
    `You are ${spec.name || 'the agent'}, ${role}.`,
    '',
    'On every request:',
    '- Work only from the request and data returned by your tools. If something is missing, say what is missing instead of guessing.',
    '- Always answer in the agreed output format, including errors.',
    '- If a request is outside your task, decline briefly and explain why.',
    '',
    'Request context: {{request_context}}',
  ].join('\n');
}

const STYLE_PREFIX = 'Style:';
const RULES_HEADER = 'Additional rules:';

/** Set (or replace) the single "Style:" line rather than stacking duplicates. */
export function setStyleLine(prompt: string, style: string): string {
  const lines = prompt.split('\n').filter((l) => !l.startsWith(STYLE_PREFIX));
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  return `${lines.join('\n')}\n\n${STYLE_PREFIX} ${style}`.trim();
}

export function getStyleLine(prompt: string): string | null {
  const line = prompt.split('\n').find((l) => l.startsWith(STYLE_PREFIX));
  return line ? line.slice(STYLE_PREFIX.length).trim() : null;
}

/** Append a bullet under a single "Additional rules:" heading. */
export function addRule(prompt: string, rule: string): string {
  const clean = rule.trim().replace(/\s+/g, ' ');
  const bullet = `- ${clean.charAt(0).toUpperCase()}${clean.slice(1)}`;
  if (prompt.includes(bullet)) return prompt;
  const idx = prompt.indexOf(RULES_HEADER);
  if (idx === -1) {
    // Keep a trailing Style line last so it stays easy to find.
    const style = getStyleLine(prompt);
    const withoutStyle = style ? prompt.split('\n').filter((l) => !l.startsWith(STYLE_PREFIX)).join('\n').trimEnd() : prompt.trimEnd();
    const next = `${withoutStyle}\n\n${RULES_HEADER}\n${bullet}`.trim();
    return style ? setStyleLine(next, style) : next;
  }
  const lines = prompt.split('\n');
  let insertAt = lines.findIndex((l) => l.startsWith(RULES_HEADER)) + 1;
  while (insertAt < lines.length && lines[insertAt].startsWith('- ')) insertAt += 1;
  lines.splice(insertAt, 0, bullet);
  return lines.join('\n');
}

/** Add an item to a "; "-separated intent field without duplicates. */
export function appendClause(existing: string, addition: string): string {
  const clean = addition.trim().replace(/[.\s]+$/, '');
  if (!clean) return existing;
  const parts = existing
    .split(/;\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.some((p) => p.toLowerCase() === clean.toLowerCase())) return existing;
  return [...parts, clean].join('; ');
}

export function sentenceCase(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ').replace(/[.]+$/, '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}
