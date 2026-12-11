// Pure-TypeScript PKZIP (STORE) archive builder with zero external runtime dependencies.
// Ensures client-side mock builds and server-restarted fallback downloads always yield a valid .zip.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getUTCFullYear());
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export interface ZipFileEntry {
  path: string;
  content: string;
}

export function buildZipBytes(entries: ZipFileEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = dosDateTime(new Date());

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path.replace(/^\/+/, ''));
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lView = new DataView(localHeader.buffer);
    lView.setUint32(0, 0x04034b50, true); // Local file header signature
    lView.setUint16(4, 20, true); // Version needed to extract (2.0)
    lView.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lView.setUint16(8, 0, true); // Compression method: 0 (STORE)
    lView.setUint16(10, dosTime, true);
    lView.setUint16(12, dosDate, true);
    lView.setUint32(14, crc, true);
    lView.setUint32(18, dataBytes.length, true); // Compressed size
    lView.setUint32(22, dataBytes.length, true); // Uncompressed size
    lView.setUint16(26, nameBytes.length, true);
    lView.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cView = new DataView(centralHeader.buffer);
    cView.setUint32(0, 0x02014b50, true); // Central directory signature
    cView.setUint16(4, 20, true); // Version made by
    cView.setUint16(6, 20, true); // Version needed
    cView.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cView.setUint16(10, 0, true); // Compression method: 0 (STORE)
    cView.setUint16(12, dosTime, true);
    cView.setUint16(14, dosDate, true);
    cView.setUint32(16, crc, true);
    cView.setUint32(20, dataBytes.length, true);
    cView.setUint32(24, dataBytes.length, true);
    cView.setUint16(28, nameBytes.length, true);
    cView.setUint16(30, 0, true); // Extra length
    cView.setUint16(32, 0, true); // Comment length
    cView.setUint16(34, 0, true); // Disk number start
    cView.setUint16(36, 0, true); // Internal attrs
    cView.setUint32(38, 0, true); // External attrs
    cView.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const eView = new DataView(eocd.buffer);
  eView.setUint32(0, 0x06054b50, true);
  eView.setUint16(4, 0, true);
  eView.setUint16(6, 0, true);
  eView.setUint16(8, entries.length, true);
  eView.setUint16(10, entries.length, true);
  eView.setUint32(12, centralSize, true);
  eView.setUint32(16, offset, true);
  eView.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

export interface AgentZipSpecInput {
  name: string;
  slug: string;
  description: string;
  model: string;
  systemPrompt: string;
  port: number;
  tools: Array<{
    id?: string;
    name: string;
    mcpServer?: string;
    scopes?: string[];
    risk?: string;
  }>;
  skills: Array<{
    id?: string;
    name: string;
    instructions?: string;
  }>;
  collaboratorAgents: Array<{
    id?: string;
    slug?: string;
    name: string;
    version?: number;
    endpoint?: string;
  }>;
  configuration: Record<string, unknown>;
}

export function buildAgentZipEntries(input: AgentZipSpecInput): ZipFileEntry[] {
  const slug = input.slug || 'custom-agent';
  const name = input.name || 'Custom Agent';
  const port = Number.isFinite(input.port) && input.port > 0 ? input.port : 8000;
  const escapedName = name.replace(/"/g, '\\"');
  const escapedDesc = (input.description || 'Headless enterprise AI agent service.').replace(/"/g, '\\"');

  const agentsMd = [
    `# AGENTS.md — ${name}`,
    '',
    `Headless Python agent service (\`${slug}\`) built with Agent Studio.`,
    '',
    '## Runtime Contract',
    '',
    `- **Model:** \`${input.model || 'example-model'}\``,
    '- **Entrypoint:** `src/main.py` (`GET /health`, `POST /invoke`)',
    `- **Configuration:** \`${slug}-config/agent.json\``,
    '',
    '## System Instructions',
    '',
    input.systemPrompt || input.description || 'Follow configured platform instructions.',
    '',
    '## Requested Capabilities',
    '',
    ...(input.tools.length > 0
      ? input.tools.map(
          (t) =>
            `- Tool **${t.name}** (\`${t.id ?? t.name}\`, risk: \`${t.risk ?? 'low'}\`, scopes: ${
              (t.scopes ?? []).join(', ') || 'none'
            })`
        )
      : ['- No external tools declared.']),
    ...(input.skills.length > 0
      ? input.skills.map((s) => `- Skill **${s.name}** (\`${s.id ?? s.name}\`)`)
      : []),
    ...(input.collaboratorAgents.length > 0
      ? input.collaboratorAgents.map(
          (a) => `- Helper agent **${a.name}** (\`${a.slug ?? a.id ?? a.name}\`)`
        )
      : []),
    '',
    '> Requested capabilities require platform policy approval prior to production runtime use.',
    '',
  ].join('\n');

  const readme = [
    `# ${name}`,
    '',
    input.description || 'Headless enterprise AI agent service.',
    '',
    '## Layout',
    '',
    '- `AGENTS.md` — Agent contract, instructions, and capability declarations',
    '- `src/main.py` — FastAPI service (`/health`, `/invoke`)',
    '- `src/agent.py` — Execution loop and prompt interpolation',
    `- \`${slug}-config/\` — Locked agent and capability manifests`,
    '- `tests/test_agent.py` — Pytest smoke tests',
    '',
    '## Container',
    '',
    '```bash',
    `docker build -t ${slug}:latest .`,
    `docker run -p ${port}:${port} ${slug}:latest`,
    '```',
    '',
  ].join('\n');

  const pyproject = [
    '[build-system]',
    'requires = ["setuptools>=68.0"]',
    'build-backend = "setuptools.build_meta"',
    '',
    '[project]',
    `name = "${slug}"`,
    'version = "0.1.0"',
    `description = "${escapedDesc}"`,
    'requires-python = ">=3.11"',
    'dependencies = [',
    '  "fastapi>=0.115.0",',
    '  "uvicorn[standard]>=0.32.0",',
    '  "pydantic>=2.9.0",',
    '  "httpx>=0.27.0",',
    ']',
    '',
    '[tool.setuptools.packages.find]',
    'where = ["."]',
    'include = ["src*"]',
    '',
    '[tool.pytest.ini_options]',
    'pythonpath = ["."]',
    'testpaths = ["tests"]',
    '',
  ].join('\n');

  const srcMain = [
    'import json',
    'from pathlib import Path',
    'from typing import Any',
    'from fastapi import FastAPI',
    'from pydantic import BaseModel, Field',
    'from src.agent import run_agent',
    '',
    `CONFIG_PATH = Path(__file__).resolve().parent.parent / "${slug}-config" / "agent.json"`,
    '',
    `app = FastAPI(title="${escapedName}", version="0.1.0")`,
    '',
    '',
    'class InvokeRequest(BaseModel):',
    '    input: str',
    '    variables: dict[str, str] = Field(default_factory=dict)',
    '',
    '',
    '@app.get("/health")',
    'def health() -> dict[str, Any]:',
    `    return {"status": "ok", "agent": "${slug}"}`,
    '',
    '',
    '@app.post("/invoke")',
    'async def invoke(req: InvokeRequest) -> dict[str, Any]:',
    '    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))',
    '    return await run_agent(req.input, req.variables, config)',
    '',
  ].join('\n');

  const srcAgent = [
    'from typing import Any',
    '',
    '',
    'async def run_agent(',
    '    user_input: str,',
    '    variables: dict[str, str],',
    '    config: dict[str, Any],',
    ') -> dict[str, Any]:',
    '    prompt = config.get("systemPrompt", "")',
    '    for key, value in {**config.get("promptVariables", {}), **variables}.items():',
    '        prompt = prompt.replace(f"{{{{{key}}}}}", str(value))',
    '    return {',
    '        "agent": config.get("slug"),',
    '        "model": config.get("model"),',
    '        "applied_tools": [t.get("id") or t.get("name") for t in config.get("tools", [])],',
    '        "applied_skills": [s.get("id") or s.get("name") for s in config.get("skills", [])],',
    '        "output": f"Processed request with {len(prompt)} chars of system instructions.",',
    '        "input": user_input,',
    '    }',
    '',
  ].join('\n');

  const dockerfile = [
    'FROM python:3.11-slim',
    'WORKDIR /srv/agent',
    'COPY pyproject.toml .',
    'RUN pip install --no-cache-dir .',
    'COPY AGENTS.md README.md ./',
    'COPY src ./src',
    `COPY ${slug}-config ./${slug}-config`,
    `EXPOSE ${port}`,
    `CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "${port}"]`,
    '',
  ].join('\n');

  const testPy = [
    'from fastapi.testclient import TestClient',
    'from src.main import app',
    '',
    'client = TestClient(app)',
    '',
    '',
    'def test_health() -> None:',
    '    response = client.get("/health")',
    '    assert response.status_code == 200',
    `    assert response.json()["agent"] == "${slug}"`,
    '',
  ].join('\n');

  const capabilities = {
    agentSlug: slug,
    requestedTools: input.tools.map((t) => ({
      id: t.id ?? t.name,
      name: t.name,
      mcpServer: t.mcpServer ?? '',
      scopes: t.scopes ?? [],
      risk: t.risk ?? 'low',
    })),
    notice: 'Requested capabilities require platform policy approval prior to production runtime use.',
  };

  return [
    { path: 'AGENTS.md', content: agentsMd },
    { path: 'README.md', content: readme },
    { path: 'pyproject.toml', content: pyproject },
    { path: 'Dockerfile', content: dockerfile },
    { path: 'src/__init__.py', content: '' },
    { path: 'src/main.py', content: srcMain },
    { path: 'src/agent.py', content: srcAgent },
    { path: 'tests/test_agent.py', content: testPy },
    { path: `${slug}-config/agent.json`, content: JSON.stringify(input.configuration, null, 2) },
    { path: `${slug}-config/capabilities.json`, content: JSON.stringify(capabilities, null, 2) },
  ];
}

export function createAgentZipBlob(input: AgentZipSpecInput): Blob {
  const bytes = buildZipBytes(buildAgentZipEntries(input));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([buffer], { type: 'application/zip' });
}
