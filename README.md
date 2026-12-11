# Agent Studio

Prototype of the **New agent** authoring experience (Build pillar front door) for an enterprise headless AI agent platform.

Users describe a headless Python backend agent service in plain language, clarify intent through interactive cards, wire versioned Component Hub capabilities with one click, inspect a live editable specification, review capability declarations and revision diffs in a dedicated Review step, and stream a container build.

---

## Run Modes

### 1. Preview Mode (One Command, Port 3000)

The root `server.ts` mounts the Express simulator from `backend/src/server.ts` in-process under `/agent-builder` and serves `frontend/` through Vite middleware (or built `frontend/dist` in production) on port `3000`. All calls go to `/agent-builder` on the same origin with no proxy or CORS.

```bash
npm run dev
```

Open `http://localhost:3000/agents/new`. Preview mode defaults `VITE_BUILDER_MODE=http` so it exercises the real HTTP/SSE simulator out of the box. You can switch to the in-browser mock at any time using the **Mock mode** toggle inside the **Developer** drawer.

### 2. Standalone / Separated Pair (Two Terminals)

`frontend/` and `backend/` share zero source code and have independent `package.json` files. Deleting the root `server.ts` leaves both folders fully functional.

**Terminal 1 — Backend Simulator (`127.0.0.1:8080`)**
```bash
cd backend
npm install
npm run dev
```

**Terminal 2 — Frontend UI (Vite proxies `/agent-builder` to `http://localhost:8080`)**
```bash
cd frontend
npm install
VITE_BUILDER_MODE=http npm run dev
```

Or run the frontend alone against its built-in in-browser mock:
```bash
cd frontend
npm install
npm run dev
```

*(Optionally run both standalone servers together from the root with `npm run dev:split`.)*

---

## Configuration Flags

- `VITE_BUILDER_MODE`: `'mock' | 'http'` (defaults to `'mock'` in standalone `frontend/`, and `'http'` in root preview). Also toggleable at runtime via **Developer → Mock mode**.
- `VITE_MOCK_TRANSPORT`: `'stream' | 'durable'` (defaults to `'stream'`). Selects whether the in-browser mock runs Section 7 SSE streaming or Section 8 durable `202` + cursor resume + cancel simulation. Also switchable in **Developer** when Mock mode is enabled.
- `BUILDER_PROXY_TARGET`: Overrides Vite's standalone proxy target (default `http://localhost:8080`).
- `BUILD_SECONDS`: Overrides the simulated backend build duration (default `25`).

---

## Architecture & Contract Boundary

| Layer | Files | Responsibility |
| --- | --- | --- |
| **Network & Contract** | `frontend/src/builder/httpClient.ts` | Stream HTTP `POST /agent-builder/api/v1/agents` client |
| **Network & Contract** | `frontend/src/builder/sse.ts` | Incremental chunk-safe SSE parser and `stageFromFrame` |
| **Network & Contract** | `frontend/src/builder/compileSpec.ts` | **Single translation boundary** from rich `AgentSpec` to service-defined `configuration` |
| **Network & Contract** | `frontend/src/builder/client.ts`, `config.ts`, `types.ts`, `mockClient.ts` | Swappable `BuilderClient` interface and mock transports |
| **State Orchestration** | `frontend/src/state/studioStore.ts` | Consumes only `BuildEvent`s and manages UI specification & revisions |
| **Conversation logic** | `frontend/src/conversation/*` | Pure functions: tailored clarifying questions (`clarify.ts`, `domain.ts`), follow-up interpreter (`followUp.ts`), instruction drafting (`instructions.ts`), next-step chips (`nextSteps.ts`) |
| **Pure UI** | `frontend/src/components/*`, `frontend/src/pages/NewAgentPage.tsx`, `frontend/src/hub/*`, `frontend/src/styles/*` | Presentational components, CSS tokens, and sample Component Hub data |
| **Simulator Backend** | `backend/src/*` | Express simulator exporting `createApp` (`server.ts`) and listener (`main.ts`) |

> **Contract adaptation note:** `frontend/src/builder/compileSpec.ts` is the **single file to adapt** when the real builder service adds native support for runtime profiles, workflow graphs, or source publication. Do not add non-contract fields to the backend simulator; keep changes documented here so swapping to the real service remains a single-constant change.

---

## Studio layout and conversation

The authoring screen follows a studio-style layout: a collapsible **side nav** (Build is live; Test, Deploy, Monitor, Security and Governance are visible but disabled), a **top bar** (agent name, lifecycle, Describe → Review → Build steps, **Review and build**), and three columns once a conversation starts:

1. **Chat**: messages, one-at-a-time clarifying questions, Component Hub suggestions, next-step chips and the composer (Enter sends, Shift+Enter adds a line).
2. **Workspace**: the editable **Specification** (with a section index) or the **Code** tab, which shows the compiled `configuration.json`, the composed system prompt and the request body.
3. **Run settings**: model, temperature, output length, runtime profile and container settings. Toggle it from the top bar.

How the conversation behaves:

- **Clarifying questions are tailored.** `planClarifyingQuestions` detects the agent's domain (credit analysis, document review, incident response, research, reconciliation, support, or general), skips anything the brief already answers, marks a recommended answer, and lets you pick several data sources or boundaries. Builder questions it cannot classify are shown word for word.
- **Follow-ups are interpreted, not appended.** `interpretFollowUp` applies every request in a message ("use the fast model and add web search. Never give investment advice"): Hub components, tone, model and tuning, port and registry, approvals and subagents, boundaries, output format, callers, task, variables and publication. Questions ("what tools does it have?") are answered without changing the spec, and anything else becomes an explicit rule under *Additional rules*. Each turn lists its changes as chips that jump to the field, with **Undo**.

## Testing

Run all unit tests (frontend + backend):
```bash
npm test
```

Run the frontend integration test against a live simulator:
```bash
# Terminal 1: cd backend && BUILD_SECONDS=0.5 npm run dev
BUILDER_URL=http://127.0.0.1:8080 npx vitest run frontend/test/httpClient.integration.test.ts
```
