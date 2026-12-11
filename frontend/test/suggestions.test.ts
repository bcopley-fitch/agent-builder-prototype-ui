import { describe, expect, it } from 'vitest';
import { computeHubSuggestions } from '../src/hub/suggestions';

describe('computeHubSuggestions', () => {
  it('proposes relevant Component Hub items from prompt keywords', () => {
    const suggestions = computeHubSuggestions(
      'Search regulatory filings on the web, read PDF contracts, and summarise compliance findings'
    );
    const ids = suggestions.map((s) => s.item.id);
    expect(ids).toContain('tool-web-search');
    expect(ids).toContain('tool-file-reader');
    expect(ids).toContain('skill-summarising');
  });

  it('excludes already selected IDs and deprecated components', () => {
    const suggestions = computeHubSuggestions(
      'webhook escalation legacy file search',
      ['tool-web-search@2.1.0']
    );
    const ids = suggestions.map((s) => s.item.id);
    expect(ids).not.toContain('tool-web-search');
    expect(ids).not.toContain('tool-legacy-webhook');
  });
});
