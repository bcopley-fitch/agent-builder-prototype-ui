import JSZip from 'jszip';

export interface ZipAgentInput {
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

export async function generateAgentZip(input: ZipAgentInput): Promise<Buffer> {
  const zip = new JSZip();
  const slug = input.slug || 'agent-service';
  const port = Number.isFinite(input.port) && input.port > 0 ? input.port : 8000;
  const escapedName = input.name.replace(/"/g, '\\"');
  const escapedDesc = (input.description || 'Headless AI agent service').replace(/"/g, '\\"');

  const agentsMd = [
    `# AGENTS.md — ${input.name}`,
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
    `# ${input.name}`,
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
    '## Endpoints',
    '',
    '- `GET /health` — Service health probe',
    '- `POST /invoke` — Invoke the agent with JSON payload `{ "input": "...", "variables": {} }`',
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

  zip.file('AGENTS.md', agentsMd);
  zip.file('README.md', readme);
  zip.file('pyproject.toml', pyproject);
  zip.file('Dockerfile', dockerfile);
  zip.file('src/__init__.py', '');
  zip.file('src/main.py', srcMain);
  zip.file('src/agent.py', srcAgent);
  zip.file('tests/test_agent.py', testPy);
  zip.file(`${slug}-config/agent.json`, JSON.stringify(input.configuration, null, 2));
  zip.file(`${slug}-config/capabilities.json`, JSON.stringify(capabilities, null, 2));

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
