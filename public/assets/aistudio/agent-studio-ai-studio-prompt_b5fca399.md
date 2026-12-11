Build a polished, production-quality prototype of **"Agent Studio"**: the "New agent" experience of an enterprise agent platform. A user creates an AI agent by describing it in plain language; the app turns that conversation into an explicit, reviewable specification, builds it, and hands back a deployable container image (and optionally source). The feel should be like Google AI Studio's "Build" mode: a conversational prompt on one side, a live editable specification on the other, and smart suggestions the user accepts with one click and sees visibly wired in ("Do you need a database?" → click → it's set up). Non-experts should be wowed; power users should keep full control.

This is a two-part prototype in one repository: `frontend/` (the UI) and `backend/` (a deterministic simulator of the real builder service, section 9) in separate folders, so the whole flow can be tested end to end locally before the UI is moved anywhere. The UI must also run on its own against a built-in mock. All UI network access sits behind one small swappable module that speaks the real HTTP contract in section 7, so it can later be pointed at the real service by changing one constant.

## 1. Product context (follow this; it comes from the platform's architecture docs)
The platform has six lifecycle pillars: **Build, Test, Deploy, Monitor, Security, Governance**. This app is only the **front door of Build**. Do not build the other pillars, but leave visible, disabled hand-off buttons after a successful build ("Test in playground", "Submit for review") with a tooltip "Available in a later release".

Principles from the docs that must shape the UI:
- **Conversation becomes a specification.** Authoring by chat must help establish the business task, audience, outputs, boundaries, model needs, tools, skills and collaborators, then show a **reviewable configuration** before anything is built. Never build straight from chat.
- **A conversation is not permission.** Adding a tool or capability only *requests* it. Show requested scopes and a risk level (low/medium/high) on every tool, and a persistent notice: "Requested capabilities are reviewed before use. Adding one here does not grant access." Make requested capabilities visible in the review step ("Capability declarations").
- **The container image is the deliverable**, not a ZIP. Source is retained for traceability. A source ZIP download is offered only when the service returns a download link.
- **Runtime profiles, not free-form images.** The user chooses a profile; the platform decides the approved base image. Do not let users type a base image.
- **Reusable components.** Tools, agents, skills and prompts come from a shared, versioned **Component Hub**. Selected components are pinned to an exact version (never "latest").
- **Revisions and change tracking.** Every build of the same agent is a new revision; show what changed since the last revision. Unbuilt edits are "draft changes" that can be discarded back to the last built revision.
- **Honest about AI.** Add a small note: builds are reproducible from locked inputs, but a model may not make identical choices every run.

## 2. Tech constraints (the code will be moved into an existing app)
- **Repository layout:** `frontend/` and `backend/` side by side, each with its own `package.json`, plus a root `README.md`. No shared source code between them: the only link is the HTTP contract. Everything below under `src/` lives in `frontend/`.
- React 18 + TypeScript + Vite, `react-router-dom` v6, `zustand`. Nothing else heavy.
- **No Tailwind and no component library.** Plain CSS with custom properties (one `tokens.css`: colors, spacing, radius, type scale, shadows; light and dark via `prefers-color-scheme`). Inline SVG icons. This lets the tokens be mapped onto another design system.
- Presentational components: props in, callbacks out. Only `NewAgentPage` and the store talk to the builder module.
- Layout:
  - `src/builder/`: `types.ts`, `client.ts` (interface), `httpClient.ts`, `mockClient.ts`, `sse.ts`, `compileSpec.ts`, `fixtures.ts`, `config.ts`
  - `src/hub/`: `catalog.ts` (mock Component Hub data), `suggestions.ts`
  - `src/state/studioStore.ts`
  - `src/components/`: small single-purpose components
  - `src/pages/NewAgentPage.tsx`
  - `src/styles/tokens.css`, `src/styles/app.css`
- `config.ts` exports `BUILDER_MODE: 'mock' | 'http'` (default `'mock'`, overridable with `VITE_BUILDER_MODE`), `BUILDER_BASE = '/agent-builder'`, `BUILDER_CONTRACT: 'stream' | 'durable'` (default `'stream'`; selects which HTTP client implementation is used in `http` mode) and `MOCK_TRANSPORT: 'stream' | 'durable'` (default `'stream'`, for the in-browser mock).
- No real company, product or person names, logos, internal URLs, API keys, authentication, analytics or third-party services. Use neutral placeholders (`registry.example.com/agents`, model `example-model`).
- Accessible by default: keyboard navigation, visible focus, labelled inputs, `aria-live` progress, 4.5:1 contrast, honour `prefers-reduced-motion`.

## 3. The experience
One page, `/agents/new`, two panes (stacked on mobile). Header shows the agent name, a lifecycle chip (`in_process` → `building` → `built`, or `failed`), and a progress ring driven by completed steps (basics, prompt, tools, skills).

**Left pane: conversation**
- Empty state: large prompt box ("Describe the agent you want to build"), 4 example chips, "Start building".
- Assistant replies as chat bubbles. Clarifying questions appear as **interactive cards**, not a form: each has 2 to 4 tappable suggested answers plus free text, and one "Accept suggestions" button answers the rest. Questions should cover task, audience, outputs, boundaries, tools, skills.
- **Suggestion cards** (the Firebase-style moment): after the agent is understood, propose Hub components (a web-search tool, a file-reader tool, a data-lookup tool, a summarising skill, a report-template prompt, a helper agent). Each card shows type, name, pinned version, owner, one-line reason, **Add** and **Not now**. Add plays a short fly-in animation into the right pane and shows "Wired up ✓". Compute suggestions client-side from keywords, isolated in `suggestions.ts` as a replaceable function.
- A text box at the bottom for follow-ups ("make it more formal", "add a tool that…").

**Right pane: live specification (always editable)**
Cards fill in as the conversation proceeds, with a subtle highlight when the assistant changes something:
1. **Intent**: business task, audience, expected outputs, boundaries. These are UI-side fields that are composed into the system prompt text (the contract has no separate fields).
2. **Basics**: name, slug (auto kebab-case from name, editable), description.
3. **Instructions**: large prompt editor. Any `{{variable}}` typed becomes a variable chip; a Variables table (name, default value) stays in sync and chips jump to rows.
4. **Model**: dropdown (`example-model`, `example-model-fast`), advanced settings collapsed.
5. **Runtime profile**: two selectable cards, **Standard agent** (default: a single agent loop with tools, checkpoints and bounded execution) and **Agentic workflow** (a supervisor that follows versioned skills and rules and delegates to specialist subagents). Show the profile's plain-language behaviour. Base image is shown read-only as "Managed by the platform". Also show registry and port (number input with validation).
6. **Workflow** (visible only for the Agentic workflow profile): orchestrator objective, input and output contracts, completion criteria; steps and business rules (ordered list) including **approval points** ("pause for human approval before…"); named subagents (name, responsibility, instructions, allowed tools/skills); budgets (max delegation depth, concurrency, time limit, spend limit). Note: "Approvals and protected actions are enforced by the platform, not by the model."
7. **Tools**: list with name, server, scopes (tag input), risk badge; high risk shows "Needs extra review". Add from the Hub or manually.
8. **Skills**, **Helper agents**, **Prompts**: list from the Hub or manual; helper agents show slug, name, release version and endpoint.
9. **Source publication** (optional, collapsed): *Disabled* (default, source is kept in platform storage), *Publish to an existing repository* (mock repository and branch picker), *Create a repository and publish* (shows "Needs separate permission"). Result status later shows `not_requested | pending | succeeded | failed`.
- **Component Hub drawer** ("Browse components"): searchable, filter by type (tool, agent, skill, prompt), shows owner, status (published, deprecated), description, scopes/risk, version list. Selecting pins an exact version; a deprecated component shows a warning. A "Resolved at build" panel lists every component with its pinned version. Label the whole thing "Component Hub (sample data)".
- Sticky footer: readiness checklist ("Name ✓ Instructions ✓ Runtime ✓"), a **"Review and build"** button (disabled with an explanation until valid) and "Discard draft changes" (restores the last built revision; only enabled when there are unbuilt changes). Validation errors appear inline next to the field.
- **Review step** before building: a read-only summary of the whole specification, a "Capability declarations" table (every tool with scopes and risk), the resolved component versions, the publication mode, and a "What changed since revision N" list when a previous revision exists. Primary button "Build agent".
- A "Developer" toggle shows the raw configuration JSON and raw stream frames.

## 4. Build experience
- Full-width progress view: vertical timeline with the stages *Queued → Resolving inputs → Generating code → Generating config → Validating → Building container → Publishing image → Done*, each pending, active (spinner) or done (check), with a live elapsed timer and a calm animated background. Never a blank screen. Builds can take up to 20 minutes: show reassurance text, and after 2 minutes a hint that closing the tab is safe only in durable mode (in stream mode say "keep this tab open").
- A dropped connection must not look like a failed build: show "Reconnecting…" and, in the mock durable transport, resume from the last event id.
- `needs_input` during a build: show the questions inline in the timeline and continue after the user answers.
- **Success**: celebration moment (subtle, respects reduced motion); the agent summary with revision number; a primary **Container image** card (image name, tag, short digest; copy button); a secondary **Download source (ZIP)** link only if a download link is provided; a mock file-tree preview; publication status; lifecycle chip `built`; disabled hand-offs ("Test in playground", "Submit for review"); and "Build another change" (same conversation, next revision) and "Back to agents".
- **Failure**: friendly message, a collapsible "Details for developers", "Try again" and "Edit specification". The last successful build stays available.
- **Cancel** button aborts the request (and calls the cancel hook if the client provides one). Handle every state: empty, streaming, needs input, ready, failed, timeout, cancelling, cancelled.

## 5. Mock behaviour (so the prototype is demoable)
`mockClient.ts` implements the same interface and emits realistic events (about 25 seconds for a full build):
- A vague prompt (under about 12 words, or containing the word "ask") → `needs_input` with 3 to 4 questions.
- A specific prompt or a full configuration → staged progress → `ready` with `zipFile: "<slug>.zip"`, `downloadUrl: "/agent-builder/api/v1/agents/downloads/<slug>.zip"`, and mock `imageUri` and `digest`.
- A prompt containing "fail" → `failed` with a friendly message.
- Heartbeat events while idle.
- With `MOCK_TRANSPORT = 'durable'`, emulate the target contract in section 8: a `202` acceptance, separate status and event streams with event ids, a simulated disconnect mid-build and a resume, and a cancel call.

## 6. The builder module interface (keep exactly this shape)
```ts
type BuildStage = 'queued' | 'resolving_inputs' | 'understanding' | 'generating_code' | 'generating_config'
  | 'validating' | 'building_image' | 'publishing_image' | 'packaging' | 'finalizing' | 'done';
type BuildResult = { status: 'ready' | 'needs_input' | 'failed'; message: string; questions: string[];
  zipFile: string | null; downloadUrl: string | null; imageUri?: string | null; digest?: string | null };
type BuildEvent =
  | { type: 'thread'; threadId: string }
  | { type: 'accepted'; agentId: string; revision: number; buildId: string }   // durable transport only
  | { type: 'stage'; stage: BuildStage }
  | { type: 'heartbeat' }
  | { type: 'frame'; raw: unknown; eventId?: string }                          // for the Developer view
  | { type: 'result'; result: BuildResult }
  | { type: 'error'; code: string; message: string; status: number | null };
interface BuilderClient {
  send(req: { message: string; threadId?: string | null }, onEvent: (e: BuildEvent) => void, signal: AbortSignal): Promise<void>;
  resume?(buildId: string, lastEventId: string | null, onEvent: (e: BuildEvent) => void, signal: AbortSignal): Promise<void>;
  cancel?(buildId: string): Promise<void>;
}
```
`studioStore` consumes only `BuildEvent`s. Everything contract-specific lives in `httpClient.ts`, `sse.ts` and `compileSpec.ts`:
```ts
// The UI owns a rich specification (intent, runtime profile, workflow, publication, pinned Hub components).
// compileSpec is the ONLY place that turns it into what the builder service understands today.
function compileSpec(spec: AgentSpec): { message: string; configuration: BuilderConfiguration };
```

## 7. The real HTTP contract that `httpClient.ts` implements today
The service is a FastAPI app. Its OpenAPI (served by the service itself) declares `POST {BUILDER_BASE}/api/v1/agents` with the body `{ "message": string (required), "threadId"?: string }` and a streaming response. The OpenAPI does **not** describe the stream frames, so they are documented below from observed behaviour.
- `POST {BUILDER_BASE}/api/v1/agents`, `Content-Type: application/json`, `Accept: text/event-stream`. No auth header. Use `fetch` and read `response.body` as a stream (not `EventSource`, which cannot POST).
- The response is Server-Sent Events: `data: <json>` frames separated by blank lines; lines starting with `:` are comments (`: heartbeat` while idle). Decode incrementally and be safe against chunk boundaries splitting a frame.
- Frames:
  - First: `{ "type": "thread", "threadId": "thread-<hex>", "message": "…" }`. Keep `threadId` and send it on every follow-up to continue the same conversation (this is how a new revision of the same agent is requested).
  - Progress: `{ "namespace": string[], "data": { … } }`. Empty `namespace` = main orchestrator; non-empty (for example `["task:code-generator"]`, `["task:config-generator"]`) = a sub-task. Map `task:code-generator` → `generating_code`, `task:config-generator` → `generating_config`, packaging or archive activity → `packaging`. Put this in one function `stageFromFrame(frame)` that is easy to replace; ignore frames you do not recognise.
  - Terminal result: a frame carrying `structured_response` at `data.model.structured_response` or `data.structured_response`: `{ "status": "ready" | "needs_input" | "failed", "message": string, "questions"?: string[], "zipFile"?: string, "downloadUrl"?: string }`. The last frame is `{ "namespace": [], "data": { "_ParentNotifierMiddleware.after_agent": null } }`.
  - The stream ending without a terminal result is a **failure** ("The builder stopped responding before the build finished").
- **Compiling the specification (`compileSpec.ts`).** The builder's orchestrator takes a free-text or JSON `message` and decides what to generate; it ignores unknown JSON keys and has no fields for runtime profile, workflow or publication. So the UI keeps the full rich spec in its own state and `compileSpec` packages it as follows. A full build request is `message` = a short natural-language **brief** followed by `"Create an agent from this configuration:\n" + JSON.stringify(configuration, null, 2)`, where `configuration` contains only fields the service defines:
  `{ name, slug (lowercase kebab-case), description, model, language: "python", systemPrompt, promptVariables: Record<string,string>, tools: [{ id, name, mcpServer, scopes: string[], risk: "low"|"medium"|"high" }], collaboratorAgents: [{ id, slug, name, version: number, endpoint }], skills: [{ id, name, instructions, resources: [{ path, kind }] }], containerConfig: { baseImage, targetRegistry, port: number } }`
  - **Intent** (task, audience, outputs, boundaries) is composed into `systemPrompt`.
  - **Runtime profile** is stated in the brief using the builder's own profile names: *Standard agent* → `langgraph-workflow`; *Agentic workflow* → `deepagents-autonomous` (open-ended planning and delegation) or `deepagents-hybrid` (a fixed domain sequence plus bounded delegation), chosen by whether the Workflow card has ordered steps.
  - **Workflow** card: the objective, input/output contracts and completion criteria go into `systemPrompt`; each ordered step or business rule (including approval points) becomes a `skills[]` entry whose `instructions` hold the rule; each named subagent (responsibility, instructions, allowed tools) is described in the brief and as a skill; budgets (delegation depth, concurrency, time, spend) are stated as plain constraints in the brief.
  - **Hub pins** become the matching `tools`, `skills` and `collaboratorAgents` entries with the pinned version in the `id` (for example `tool-web-search@2.1.0`).
  - **Source publication**: the builder currently delivers a ZIP and has no GitHub publication, so this choice is stored and shown in the UI but never sent; the brief says "no GitHub deployment (deliver a ZIP)". If the user picks a publish mode, show the notice "Saved with your specification; publishing is not available in this builder yet."
  - `baseImage` is a fixed default constant (never user-editable).
- Errors before streaming starts are non-2xx JSON: `{ "detail": { "error": string, "code": string, "details"?: unknown } }` (validation failures use `code: "VALIDATION_ERROR"`, status 422). Turn them into `{type:'error'}` events with a friendly message.
- Treat a stream with no bytes (including heartbeats) for 30 minutes as a timeout failure.
- The ZIP is downloaded with a plain `<a href={downloadUrl} download>` (no scripts, no auth header).

## 8. Target contract (mock only, via `MOCK_TRANSPORT = 'durable'`)
The platform's direction replaces the request-bound stream with durable submission and separate observation. Emulate it in the mock so the UI is ready:
- `POST /api/v1/agents` (and `PUT /api/v1/agents/{id}` with a revision precondition) → `202 Accepted` with `{ agentId, revision, buildId, phase: "queued", statusUrl, eventsUrl }`; retriable submissions carry an `Idempotency-Key` header.
- `GET {statusUrl}` → current build state. `GET {eventsUrl}` → resumable SSE with an `id:` cursor per event. Events: `status` (`phase`: `queued | running | succeeded | failed | cancelling | cancelled`, `message`, optional `imageUri`, `digest`, `error`) and `progress` (`phase`: `resolve_inputs | codegen | validate | docker_build | image_push`, `message`). Map progress phases to the stages in section 6.
- A dropped connection never cancels or restarts a build; the client reconnects from the last event id. An expired cursor returns a reset response telling the client to read current status instead.
- `POST /api/v1/agents/{id}/builds/{buildId}/cancel` → `202`; show "Cancelling…" until the state reports `cancelled`. Never claim a clean cancel while work is unresolved.

## 9. Backend simulator (`backend/`, a separate folder from `frontend/`)
A deterministic stand-in for the real builder so the UI can be tested end to end exactly as it will talk to the real service. No real model calls, no secrets, nothing beyond localhost.
- **Stack:** Node 20 + TypeScript + Express, in-memory state only, listens on `127.0.0.1:8080` (`PORT` overrides). Scripts: `npm run dev`, `npm start`, `npm test`.
- **Layout:** `backend/src/{server.ts, routes/agents.ts, sim/script.ts, sim/sseWriter.ts, sim/zip.ts, store.ts, openapi.ts}` and `backend/test/`.
- **Serve everything under the prefix `/agent-builder`** (the same prefix as the real service):
  - `POST /agent-builder/api/v1/agents`: validate the body `{ message: non-empty string, threadId?: string }`; invalid input → `422` with `{ "detail": { "error", "code": "VALIDATION_ERROR", "details" } }`. Otherwise respond `200 text/event-stream` and stream exactly the frames of section 7: a `: stream-start` comment, the `thread` frame (a new `thread-<32 hex>` id unless one was sent), progress frames (supervisor frames with `namespace: []`, then `["task:code-generator"]` frames, then `["task:config-generator"]` frames, then a packaging/archive frame), the terminal supervisor frame carrying `data.model.structured_response`, and the final `_ParentNotifierMiddleware.after_agent` frame. Send `: heartbeat` comments about every 5 seconds while idle. A full build takes about 25 seconds (`BUILD_SECONDS` overrides it).
  - **Scripted behaviour** (same triggers as the in-browser mock): a vague prompt (under about 12 words, or containing "ask") → `needs_input` with 3 to 4 questions; a reply on that same `threadId` continues into a build; a specific prompt or a full configuration message → build → `ready`; the word "fail" → `failed`; the word "stall" → close the stream with **no** terminal result (to exercise the client's failure handling). A build in an existing thread is the next revision of the same agent.
  - **On `ready`:** parse the configuration JSON from the message (fall back to a slug from the text), generate a small but real ZIP in memory named `<slug>.zip` (a plausible project: `README.md`, `pyproject.toml`, `app/main.py`, `Dockerfile`, and a `<slug>-config/` folder), store an agent record, and return `zipFile` and `downloadUrl: "/agent-builder/api/v1/agents/downloads/<slug>.zip"`.
  - `GET /agent-builder/api/v1/agents` (optional `status` and `q`), `GET /agent-builder/api/v1/agents/{id}`, and `GET /agent-builder/api/v1/agents/downloads/{filename}` (`application/zip`; unknown file → `404` `{ "detail": { "error", "code": "ARCHIVE_NOT_FOUND" } }`; reject path traversal and anything not ending in `.zip`).
  - `GET /agent-builder/openapi.json`: an OpenAPI 3 document for the endpoints above, with the POST body schema and the stream described as `text/event-stream`.
  - **Optional, lower priority** (implement after the stream contract is complete): with `BUILDER_CONTRACT=durable`, `POST` returns `202` and the status, resumable event and cancel endpoints of section 8 exist under the same prefix, so the durable client can be tested too.
- **Dev wiring:** the frontend's Vite dev server proxies `/agent-builder` to `http://localhost:8080` (override with `BUILDER_PROXY_TARGET`) with generous timeouts (35 minutes), so the browser calls it same-origin, exactly like the real console will. `VITE_BUILDER_MODE=http` switches the UI from the built-in mock to the simulator. The root `README.md` gives the two-terminal steps (and an optional root `npm run dev` using `concurrently`).
- **Contract fidelity rule:** the backend must not add fields or behaviour beyond sections 7 and 8. If the UI needs something new, change the contract in one documented place (the root README) so that moving to the real service stays a swap.
- **Backend tests** (Vitest + supertest): thread frame first; exact frame shapes and the terminal result location; needs-input then follow-up then ready; the ZIP downloads and is a valid archive with the expected files; unknown and traversal downloads return 404; the 422 error shape; a stalled stream ends without a terminal result; heartbeat comments appear; list and detail reflect revisions incrementing for the same thread.
- **Frontend integration test** (Vitest, skipped unless `BUILDER_URL` is set): runs the real `httpClient` against the running simulator and asserts the event sequence thread → stages → result, and that `compileSpec` output is accepted.

## 10. Quality bar
- Make it feel finished: consistent spacing, 150 to 250 ms transitions, skeleton loaders, helpful empty states, no layout jumps.
- Focused, readable files with short comments only where non-obvious.
- A root `README.md` explaining how to run the frontend alone, the backend alone, and both together; how to switch `BUILDER_MODE`, `BUILDER_CONTRACT` and `MOCK_TRANSPORT`; and a table of "files that talk to the network" vs "pure UI files". State clearly that `compileSpec.ts` is the single file to adapt when the service's contract changes.
- Frontend Vitest tests for `sse.ts` (chunk-split frames, comments, malformed JSON), `stageFromFrame`, `suggestions.ts`, and `compileSpec` (profile selection, workflow steps becoming skills, Hub pins in ids, publication never sent, only service-defined keys in `configuration`).

Deliver the complete working project.
