import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildAgentZipEntries, buildZipBytes } from '../src/builder/zipBlob';

describe('zipBlob pure-TS PKZIP builder', () => {
  it('builds a valid PKZIP archive containing AGENTS.md and src/ Python modules', async () => {
    const entries = buildAgentZipEntries({
      name: 'Compliance Checker',
      slug: 'compliance-checker',
      description: 'Checks vendor contracts',
      model: 'example-model',
      systemPrompt: 'Analyze clauses',
      port: 8000,
      tools: [
        {
          id: 'tool-web-search@2.1.0',
          name: 'Enterprise Web Search',
          mcpServer: 'mcp://search',
          scopes: ['web:read'],
          risk: 'low',
        },
      ],
      skills: [{ id: 'skill-summarising@1.4.0', name: 'Summarising' }],
      collaboratorAgents: [],
      configuration: { name: 'Compliance Checker', slug: 'compliance-checker' },
    });

    const bytes = buildZipBytes(entries);
    // PK\x03\x04 local file header magic
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files);

    expect(names).toContain('AGENTS.md');
    expect(names).toContain('README.md');
    expect(names).toContain('pyproject.toml');
    expect(names).toContain('Dockerfile');
    expect(names).toContain('src/__init__.py');
    expect(names).toContain('src/main.py');
    expect(names).toContain('src/agent.py');
    expect(names).toContain('tests/test_agent.py');
    expect(names).toContain('compliance-checker-config/agent.json');
    expect(names).toContain('compliance-checker-config/capabilities.json');
    expect(names).not.toContain('index.html');

    const agentsMd = await zip.file('AGENTS.md')?.async('string');
    expect(agentsMd).toContain('Compliance Checker');
    expect(agentsMd).toContain('Enterprise Web Search');
  });
});
