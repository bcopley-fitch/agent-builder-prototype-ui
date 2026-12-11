# Agent Studio Backend Simulator

Deterministic local simulator of the Agent Builder FastAPI stream service. Keeps all state in memory and serves endpoints under `/agent-builder`.

## Scripts

- `npm run dev` — Start the simulator on `http://127.0.0.1:8080` with file watching (`PORT` and `HOST` override).
- `npm start` — Run without file watching.
- `npm test` — Run the Vitest + Supertest verification suite.
- `npm run lint` — Type-check with TypeScript.

## Environment Variables

- `PORT` (default `8080`)
- `HOST` (default `127.0.0.1`)
- `BUILD_SECONDS` (default `25`) — Controls duration of a simulated ready build.
- `HEARTBEAT_MS` (default `5000`) — Interval for `: heartbeat` SSE comments.
